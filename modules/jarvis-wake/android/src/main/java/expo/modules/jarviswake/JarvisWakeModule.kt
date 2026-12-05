package expo.modules.jarviswake

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * "Hey Jarvis" on the phone: the on-device detector (WakeDetector), the foreground service
 * that lets it keep hearing in the background (WakeService), and bringing Jarvis forward.
 */
class JarvisWakeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("JarvisWake")

    Events("onStoppedByUser", "onWake", "onError")

    OnCreate {
      WakeService.onStoppedByUser = { sendEvent("onStoppedByUser", emptyMap<String, Any>()) }
    }

    OnDestroy {
      WakeService.onStoppedByUser = null
    }

    /** Start on-device "Hey Jarvis" detection. False if the microphone permission is missing. */
    Function("startDetector") { threshold: Double ->
      WakeDetector.start(
        context,
        threshold.toFloat(),
        onWake = { score -> sendEvent("onWake", mapOf("score" to score.toDouble())) },
        onError = { message -> sendEvent("onError", mapOf("message" to message)) },
      )
    }

    /** Stop detection and release the microphone. */
    AsyncFunction("stopDetector") {
      WakeDetector.stop()
    }

    Function("isDetecting") {
      WakeDetector.isRunning
    }

    /**
     * Start the visible listening service. Only called while the app is in the foreground,
     * so a plain startService is allowed; the service then promotes itself. (Not
     * startForegroundService: if Android then refused the promotion, that would crash the app.)
     */
    Function("startService") { title: String, text: String ->
      val intent = Intent(context, WakeService::class.java).putExtra("title", title).putExtra("text", text)
      try {
        context.startService(intent)
        true
      } catch (e: Exception) {
        Log.e("JarvisWake", "Couldn't start the listening service", e)
        WakeService.lastError = e.message ?: e.javaClass.simpleName
        false
      }
    }

    /** Why the listening service last failed to start (null if it's fine). */
    Function("serviceError") {
      WakeService.lastError
    }

    Function("stopService") {
      context.stopService(Intent(context, WakeService::class.java))
    }

    Function("isServiceRunning") {
      WakeService.running
    }

    /**
     * Bring Jarvis to the front. Android allows this from the background only in some cases
     * (Jarvis still in Recents, or "Display over other apps" granted); returns whether the
     * request was made, not whether Android honoured it.
     */
    Function("bringToFront") {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return@Function false
      launch.addFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP,
      )
      try {
        context.startActivity(launch)
        true
      } catch (e: Exception) {
        false
      }
    }

    /**
     * Why the app last closed abnormally (Android 11+): a Java crash with its message, a
     * native crash with the library and readable parts of its backtrace, or a freeze.
     * null if the last exits were normal. For the diagnostics panel.
     */
    Function("lastCrash") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return@Function null
      val am = context.getSystemService(ActivityManager::class.java) ?: return@Function null
      val exit = am.getHistoricalProcessExitReasons(context.packageName, 0, 10).firstOrNull {
        it.reason == ApplicationExitInfo.REASON_CRASH ||
          it.reason == ApplicationExitInfo.REASON_CRASH_NATIVE ||
          it.reason == ApplicationExitInfo.REASON_ANR
      } ?: return@Function null
      val kind = when (exit.reason) {
        ApplicationExitInfo.REASON_CRASH -> "java crash"
        ApplicationExitInfo.REASON_CRASH_NATIVE -> "native crash"
        else -> "app froze (ANR)"
      }
      // Native crashes and ANRs carry a trace (a binary tombstone for native ones):
      // keep the readable lines that name code, which is what's needed to find the cause.
      val details = try {
        exit.traceInputStream?.use { input ->
          val bytes = input.readBytes()
          val text = String(bytes, 0, minOf(bytes.size, 400_000), Charsets.ISO_8859_1)
          Regex("[\\x20-\\x7e]{6,}").findAll(text).map { it.value.trim() }
            .filter { line ->
              listOf(".so", "Abort message", "signal", "Exception", "Error", "at ", "jarviswake", "onnx").any { line.contains(it) }
            }
            .distinct()
            .take(25)
            .joinToString("\n")
        } ?: ""
      } catch (e: Throwable) {
        "trace unreadable: ${e.message}"
      }
      mapOf(
        "kind" to kind,
        "at" to exit.timestamp.toDouble(),
        "description" to (exit.description ?: ""),
        "details" to details,
      )
    }

    Function("canDrawOverlays") {
      Settings.canDrawOverlays(context)
    }

    Function("openOverlaySettings") {
      val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }
  }
}
