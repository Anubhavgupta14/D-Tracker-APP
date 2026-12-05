import { requireOptionalNativeModule, type EventSubscription } from "expo";

/**
 * "Hey Jarvis" on Android: the on-device detector (openWakeWord models, see NOTICE.md),
 * the foreground service that keeps it hearing in the background, and bringing Jarvis to
 * the front. null on APKs built before this module existed, so callers must check.
 */
export interface JarvisWakeNative {
  /** Start detection; false if the microphone permission is missing. Threshold 0–1. */
  startDetector(threshold: number): boolean;
  /** Stop detection and release the microphone. */
  stopDetector(): Promise<void>;
  isDetecting(): boolean;
  startService(title: string, text: string): boolean;
  stopService(): void;
  isServiceRunning(): boolean;
  /** Why the service last failed to start. Only in builds with the safe service start. */
  serviceError?(): string | null;
  /** Why the app last closed abnormally (Android 11+). Only in builds that have it. */
  lastCrash?(): { kind: string; at: number; description: string; details: string } | null;
  bringToFront(): boolean;
  canDrawOverlays(): boolean;
  openOverlaySettings(): void;
  addListener(event: "onWake", listener: (e: { score: number }) => void): EventSubscription;
  addListener(event: "onError", listener: (e: { message: string }) => void): EventSubscription;
  addListener(event: "onStoppedByUser", listener: () => void): EventSubscription;
}

export default requireOptionalNativeModule<JarvisWakeNative>("JarvisWake");
