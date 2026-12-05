package expo.modules.jarviswake

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
import java.nio.FloatBuffer

/**
 * On-device "Hey Jarvis" detection with openWakeWord's models (see NOTICE.md), run with
 * ONNX Runtime. A Kotlin port of openWakeWord's streaming pipeline, checked against it:
 *
 *   every 80 ms (1280 samples @ 16 kHz, plus 480 samples of context)
 *     → melspectrogram.onnx  → 8 frames × 32 mel bins, scaled x/10 + 2
 *     → embedding_model.onnx on the last 76 mel frames → one 96-number embedding
 *     → hey_jarvis.onnx on the last 16 embeddings → a score from 0 to 1
 *
 * Audio never leaves the phone. One detector per process; it owns the microphone while it
 * runs, so it must be stopped before anything else (speech recognition) records.
 */
object WakeDetector {
  private const val RATE = 16_000
  private const val CHUNK = 1280
  private const val CONTEXT = 480
  private const val MEL_BINS = 32
  private const val MEL_WINDOW = 76
  private const val EMB_SIZE = 96
  private const val EMB_WINDOW = 16
  /** Minimum gap between two wakes, so one "Hey Jarvis" fires once. */
  private const val DEBOUNCE_MS = 2000L

  private var env: OrtEnvironment? = null
  private var melSession: OrtSession? = null
  private var embSession: OrtSession? = null
  private var kwSession: OrtSession? = null

  @Volatile private var running = false
  private var thread: Thread? = null

  val isRunning: Boolean
    get() = running

  /** Loads the models once per process (about 3.7 MB). */
  @Synchronized
  private fun ensureModels(context: Context) {
    if (kwSession != null) return
    val e = OrtEnvironment.getEnvironment()
    val opts = OrtSession.SessionOptions().apply {
      setIntraOpNumThreads(1)
      setInterOpNumThreads(1)
    }
    fun load(name: String) = e.createSession(context.assets.open("openwakeword/$name").use { it.readBytes() }, opts)
    melSession = load("melspectrogram.onnx")
    embSession = load("embedding_model.onnx")
    kwSession = load("hey_jarvis.onnx")
    env = e
  }

  /**
   * Start listening. `onWake(score)` and `onError(message)` are called from the detector's
   * own thread. Returns false if the microphone permission is missing.
   */
  @Synchronized
  fun start(context: Context, threshold: Float, onWake: (Float) -> Unit, onError: (String) -> Unit): Boolean {
    if (running) return true
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      return false
    }
    running = true
    val app = context.applicationContext
    thread = Thread({ loop(app, threshold, onWake, onError) }, "JarvisWake").apply {
      priority = Thread.NORM_PRIORITY
      start()
    }
    return true
  }

  /** Stop and release the microphone (waits briefly for the thread to finish). */
  fun stop() {
    val t: Thread?
    synchronized(this) {
      running = false
      t = thread
      thread = null
    }
    try {
      t?.join(1500)
    } catch (e: InterruptedException) {
      Thread.currentThread().interrupt()
    }
  }

  private fun loop(context: Context, threshold: Float, onWake: (Float) -> Unit, onError: (String) -> Unit) {
    var recorder: AudioRecord? = null
    try {
      ensureModels(context)
      val minBuf = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      recorder = AudioRecord(
        MediaRecorder.AudioSource.VOICE_RECOGNITION,
        RATE,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
        maxOf(minBuf, CHUNK * 2 * 4),
      )
      if (recorder.state != AudioRecord.STATE_INITIALIZED) throw IllegalStateException("Couldn't open the microphone")
      recorder.startRecording()
      Log.i("JarvisWake", "Listening for \"Hey Jarvis\" (threshold $threshold)")

      val pipeline = Pipeline()
      val chunk = ShortArray(CHUNK)
      var lastWake = 0L
      while (running) {
        var read = 0
        while (read < CHUNK && running) {
          val n = recorder.read(chunk, read, CHUNK - read)
          if (n < 0) throw IllegalStateException("Microphone read failed ($n)")
          read += n
        }
        if (!running) break
        val score = pipeline.process(chunk) ?: continue
        val now = SystemClock.elapsedRealtime()
        if (score >= threshold && now - lastWake > DEBOUNCE_MS) {
          lastWake = now
          Log.i("JarvisWake", "Heard \"Hey Jarvis\" (score $score)")
          onWake(score)
        }
      }
    } catch (e: Throwable) {
      Log.e("JarvisWake", "Wake detector stopped", e)
      running = false
      onError(e.message ?: e.javaClass.simpleName)
    } finally {
      try {
        recorder?.stop()
      } catch (e: Throwable) {
        // already stopped
      }
      recorder?.release()
      running = false
    }
  }

  /** The streaming state for one listening session (fresh each start). */
  private class Pipeline {
    private val raw = FloatArray(CHUNK + CONTEXT)
    private val mel = ArrayDeque<FloatArray>().apply { repeat(MEL_WINDOW) { addLast(FloatArray(MEL_BINS) { 1f }) } }
    private val emb = ArrayDeque<FloatArray>()
    private val melInput = FloatArray(MEL_WINDOW * MEL_BINS)
    private val kwInput = FloatArray(EMB_WINDOW * EMB_SIZE)

    /** One 80 ms chunk in; the wake score once 16 embeddings exist, otherwise null. */
    fun process(chunk: ShortArray): Float? {
      val e = env!!
      // Keep the last 1760 samples (as int16 values in floats, like openWakeWord).
      System.arraycopy(raw, CHUNK, raw, 0, CONTEXT)
      for (i in 0 until CHUNK) raw[CONTEXT + i] = chunk[i].toFloat()

      // Melspectrogram: 8 new frames of 32 bins.
      infer(e, melSession!!, "input", raw, longArrayOf(1, raw.size.toLong())) { out ->
        val frames = out.remaining() / MEL_BINS
        repeat(frames) {
          val f = FloatArray(MEL_BINS)
          for (b in 0 until MEL_BINS) f[b] = out.get() / 10f + 2f
          mel.addLast(f)
        }
      }
      while (mel.size > MEL_WINDOW) mel.removeFirst()

      // Embedding of the last 76 mel frames.
      mel.forEachIndexed { i, f -> System.arraycopy(f, 0, melInput, i * MEL_BINS, MEL_BINS) }
      infer(e, embSession!!, "input_1", melInput, longArrayOf(1, MEL_WINDOW.toLong(), MEL_BINS.toLong(), 1)) { out ->
        val v = FloatArray(EMB_SIZE)
        out.get(v)
        emb.addLast(v)
      }
      while (emb.size > EMB_WINDOW) emb.removeFirst()
      if (emb.size < EMB_WINDOW) return null

      // "Hey Jarvis" score from the last 16 embeddings.
      emb.forEachIndexed { i, v -> System.arraycopy(v, 0, kwInput, i * EMB_SIZE, EMB_SIZE) }
      var score = 0f
      infer(e, kwSession!!, "x.1", kwInput, longArrayOf(1, EMB_WINDOW.toLong(), EMB_SIZE.toLong())) { out -> score = out.get() }
      return score
    }

    private inline fun infer(
      e: OrtEnvironment,
      session: OrtSession,
      inputName: String,
      data: FloatArray,
      shape: LongArray,
      read: (FloatBuffer) -> Unit,
    ) {
      OnnxTensor.createTensor(e, FloatBuffer.wrap(data), shape).use { input ->
        session.run(mapOf(inputName to input)).use { result ->
          read((result.get(0) as OnnxTensor).floatBuffer)
        }
      }
    }
  }
}
