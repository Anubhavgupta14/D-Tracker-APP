package expo.modules.jarviswake

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * A visible "Jarvis is listening" foreground service. It does no audio work itself: it
 * keeps the app process alive and gives it Android's "microphone in use" permission while
 * in the background, so WakeDetector keeps hearing "Hey Jarvis". Must be started while
 * the app is in the foreground.
 */
class WakeService : Service() {
  companion object {
    const val CHANNEL = "jarvis_wake"
    const val NOTIFICATION_ID = 47110
    const val ACTION_STOP = "expo.modules.jarviswake.STOP"

    @Volatile var running = false
    /** Why Android refused the last start, for the app's diagnostics (null if it worked). */
    @Volatile var lastError: String? = null
    /** Set by the module so JavaScript hears when she stops it from the notification. */
    @Volatile var onStoppedByUser: (() -> Unit)? = null
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      onStoppedByUser?.invoke()
      stopSelf()
      return START_NOT_STICKY
    }

    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL) == null) {
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL, "Jarvis wake word", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Shown while Jarvis listens for its name"
          setShowBadge(false)
        },
      )
    }

    val immutable = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, immutable)
    }
    val stop = PendingIntent.getService(this, 1, Intent(this, WakeService::class.java).setAction(ACTION_STOP), immutable)

    val notification = NotificationCompat.Builder(this, CHANNEL)
      // A system icon: adaptive app icons as notification icons crash some Android versions.
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(intent?.getStringExtra("title") ?: "Jarvis is listening")
      .setContentText(intent?.getStringExtra("text") ?: "Say \"Hey Jarvis\" to talk")
      .setOngoing(true)
      .setSilent(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setContentIntent(open)
      .addAction(0, "Stop listening", stop)
      .build()

    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0
    try {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
      running = true
      lastError = null
    } catch (e: Throwable) {
      // Android refuses a microphone service started from the background, or without the mic
      // permission. Safe to just stop: it was started with startService, not
      // startForegroundService, so there's no "must call startForeground" deadline to miss.
      Log.e("JarvisWake", "Couldn't start the listening service", e)
      lastError = e.message ?: e.javaClass.simpleName
      running = false
      stopSelf()
    }
    // Not sticky: Android wouldn't let it restart the microphone from the background anyway.
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }
}
