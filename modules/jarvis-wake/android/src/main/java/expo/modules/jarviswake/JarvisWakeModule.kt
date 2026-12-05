package expo.modules.jarviswake

import android.content.Context
import android.content.Intent
import android.net.Uri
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
