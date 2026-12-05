/**
 * "Hey Jarvis" wake word: an on-device detector (openWakeWord's models run natively in
 * modules/jarvis-wake; no audio leaves the phone) and, when it hears "Hey Jarvis", opens
 * the Jarvis tab and starts a voice turn, the same as tapping the orb. Jarvis then
 * listens, answers aloud and runs whatever she asked.
 *
 * - While the app is open it just listens.
 * - "Keep listening when closed" starts a visible microphone foreground service
 *   (modules/jarvis-wake) so Android lets the engine keep hearing in the background.
 *   Woken there, Jarvis tries to bring itself to the front; if Android doesn't allow it,
 *   a notification says "Tap to talk".
 * - It pauses while Jarvis itself is listening or speaking (one microphone, and Jarvis
 *   saying its own name mustn't wake it).
 *
 * Needs an APK with the jarvis-wake module. On older APKs `wakeAvailable` is false.
 */
import { File, Paths } from "expo-file-system";
import * as Notifications from "expo-notifications";
import { useSyncExternalStore } from "react";
import { AndroidImportance } from "expo-notifications";
import {
  AppState,
  PermissionsAndroid,
  Platform,
  type AppStateStatus,
} from "react-native";
import JarvisWake from "../../../modules/jarvis-wake";
import { PEOPLE } from "../config";
import { buzz } from "../fx";

/**
 * Score (0–1) needed to wake. In testing "Hey Jarvis" scored ~0.99 and other speech
 * ~0.003, so 0.5 (openWakeWord's default) leaves plenty of margin either way.
 */
const THRESHOLD = 0.5;
const ALERT_CHANNEL = "jarvis_wake_alert";

export const wakeAvailable =
  Platform.OS === "android" && typeof JarvisWake?.startDetector === "function";

/**
 * The first wake-word build started the background service in a way that crashed the app
 * if Android refused it. Builds with the fix also have serviceError(); without it,
 * background listening stays off.
 */
export const backgroundSafe = typeof JarvisWake?.serviceError === "function";

/* ============================================================
   Her settings (kept on this phone)
   ============================================================ */

export interface WakePrefs {
  /** Say "Jarvis" to wake it while the app is open. */
  enabled: boolean;
  /** Also while the app is closed (visible "listening" notification). */
  background: boolean;
}

const prefsFile = () => {
  try {
    return new File(Paths.document, "wake.json");
  } catch {
    return null;
  }
};

function readPrefs(): WakePrefs {
  try {
    const f = prefsFile();
    const saved = f?.exists
      ? (JSON.parse(f.textSync()) as Partial<WakePrefs>)
      : {};
    return {
      enabled: saved.enabled === true,
      background: saved.background === true,
    };
  } catch {
    return { enabled: false, background: false };
  }
}

let prefs = readPrefs();

/* ============================================================
   Crash guard: if the app dies while starting the wake word, switch that part off next
   launch instead of crashing again and again.
   ============================================================ */

type Step = "service" | "detector";
const guardFile = () => {
  try {
    return new File(Paths.document, "wake-guard.json");
  } catch {
    return null;
  }
};
/** How long after a start we still blame a crash on it. */
const GUARD_MS = 12_000;
let guardTimer: ReturnType<typeof setTimeout> | undefined;

function markStarting(step: Step) {
  try {
    const f = guardFile();
    if (!f) return;
    if (!f.exists) f.create({ intermediates: true });
    // Synchronous: it must be on disk before a native crash, or the guard can't see it.
    f.writeSync(JSON.stringify({ step, at: Date.now() }));
  } catch {
    /* best effort */
  }
  clearTimeout(guardTimer);
  guardTimer = setTimeout(() => {
    try {
      guardFile()?.delete();
    } catch {
      /* already gone */
    }
  }, GUARD_MS);
}

/** A start that never finished last time = the app crashed doing it. */
function crashedLastTime(): Step | null {
  try {
    const f = guardFile();
    if (!f?.exists) return null;
    const { step } = JSON.parse(f.textSync()) as { step?: Step };
    f.delete();
    return step === "service" || step === "detector" ? step : null;
  } catch {
    return null;
  }
}

const crashed = crashedLastTime();
if (crashed) {
  prefs =
    crashed === "service"
      ? { ...prefs, background: false }
      : { enabled: false, background: false };
  try {
    prefsFile()?.writeSync(JSON.stringify(prefs));
  } catch {
    /* kept for this session */
  }
}
const crashMessage = crashed
  ? `Jarvis closed unexpectedly while starting ${crashed === "service" ? "background listening" : "the wake word"} last time, so I switched it off. Send Anubhav a screenshot of this.`
  : "";

/* ============================================================
   State the settings screen shows
   ============================================================ */

export interface WakeState {
  prefs: WakePrefs;
  listening: boolean;
  error: string;
  /** For the diagnostics in the settings sheet. */
  lastScore: number | null;
  lastHeardAt: number | null;
  /** "Test my voice": until when it runs, and the scores it heard (newest first). */
  testUntil: number | null;
  testScores: number[];
}

let state: WakeState = {
  prefs,
  listening: false,
  error: crashMessage,
  lastScore: null,
  lastHeardAt: null,
  testUntil: null,
  testScores: [],
};
const listeners = new Set<() => void>();
const publish = (patch: Partial<WakeState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export function useWake(): WakeState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state,
  );
}

export function setWakePrefs(patch: Partial<WakePrefs>) {
  // Switching something on is her asking: the microphone prompt may show once.
  if (patch.enabled || patch.background) mayAsk = true;
  prefs = { ...prefs, ...patch };
  if (!prefs.enabled) prefs.background = false;
  publish({ prefs, error: "" });
  try {
    const f = prefsFile();
    if (f) {
      if (!f.exists) f.create({ intermediates: true });
      f.writeSync(JSON.stringify(prefs));
    }
  } catch {
    /* kept for this session */
  }
  void sync();
}

/* ============================================================
   Turn requests (the wake word → a voice turn on the Jarvis tab)
   ============================================================ */

let pendingTurn = false;
const turnListeners = new Set<() => void>();

/** Ask the Jarvis tab to start listening (also used by the "Tap to talk" notification). */
export function requestWakeTurn() {
  pendingTurn = true;
  turnListeners.forEach((l) => l());
}

/** A request is waiting (e.g. made before anything was listening for it). */
export const hasWakeTurn = () => pendingTurn;

/** The Jarvis tab calls this: true once per request. */
export function consumeWakeTurn(): boolean {
  const had = pendingTurn;
  pendingTurn = false;
  return had;
}

export function onWakeTurn(cb: () => void): () => void {
  turnListeners.add(cb);
  return () => turnListeners.delete(cb);
}

/* ============================================================
   The engine
   ============================================================ */

let running = false;
let held = false;
/**
 * Treat anything but "background" as in use: on Android, AppState.currentState can be
 * "unknown" right at launch, and no change event follows because the app is already open.
 */
const inUse = (s: AppStateStatus | string | null | undefined) =>
  s !== "background";
let appActive = inUse(AppState.currentState);
let lastWake = 0;
let queue: Promise<void> = Promise.resolve();

/**
 * Only ask for the microphone right after she switches the wake word on or presses "Try
 * again", never on our own. Android's permission screen sends the app to the background
 * and back, which triggers another check; asking then would loop endlessly (the screen
 * flashes, the status bar blinks and everything lags).
 */
let mayAsk = false;

async function micAllowed(): Promise<boolean> {
  const perm = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  if (await PermissionsAndroid.check(perm)) return true;
  if (!mayAsk || !appActive) return false;
  mayAsk = false; // once per request from her
  return (
    (await PermissionsAndroid.request(perm)) ===
    PermissionsAndroid.RESULTS.GRANTED
  );
}

const readable = (e: unknown) =>
  ((e as Error)?.message ?? String(e)).slice(0, 160);

/** Resolves once the app is active (or after 3 s), plus a short settle. */
function backInFront(): Promise<void> {
  return new Promise((resolve) => {
    const done = () => setTimeout(resolve, 700);
    if (AppState.currentState === "active") return done();
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      sub.remove();
      clearTimeout(timer);
      done();
    });
    const timer = setTimeout(() => {
      sub.remove();
      resolve();
    }, 3000);
  });
}

/** Bring the engine and the background service in line with the settings and app state. */
function sync(): Promise<void> {
  queue = queue.then(doSync, doSync);
  return queue;
}

async function doSync() {
  if (!wakeAvailable) return;
  const wake = JarvisWake!;

  // The background service can only be started while the app is in the foreground.
  const wantService = prefs.enabled && prefs.background && backgroundSafe;
  if (wantService && appActive && !wake.isServiceRunning()) {
    if (await micAllowed()) {
      // The permission prompt sends Jarvis to the background for a moment: start only once
      // it's properly back in front, or Android refuses the service.
      await backInFront();
      if (appActive && prefs.enabled && prefs.background) {
        markStarting("service");
        if (
          !wake.startService(
            "Jarvis is listening",
            `Say "Hey Jarvis" anytime, Miss ${PEOPLE.her}.`,
          )
        ) {
          publish({
            error: `Background listening didn't start: ${wake.serviceError?.() ?? "Android refused"}`,
          });
        }
      }
    }
  } else if (!wantService && wake.isServiceRunning()) {
    wake.stopService();
  }

  const canHear = appActive || (wantService && wake.isServiceRunning());
  const want = prefs.enabled && !held && canHear;
  try {
    if (want && !running) {
      if (!(await micAllowed())) {
        const msg =
          "Jarvis needs the microphone for its wake word. Allow it, then press Try again.";
        if (state.error !== msg) publish({ error: msg });
        return;
      }
      markStarting("detector");
      if (!wake.startDetector(testing() ? TEST_THRESHOLD : THRESHOLD)) {
        publish({ error: "Jarvis needs the microphone for its wake word." });
        return;
      }
      running = true;
      publish({ listening: true, error: "" });
    } else if (!want && running) {
      running = false;
      await wake.stopDetector();
      publish({ listening: false });
    }
  } catch (e) {
    running = false;
    publish({ listening: false, error: readable(e) });
  }
}

async function onWake() {
  if (held || Date.now() - lastWake < 2500) return;
  lastWake = Date.now();
  buzz([30, 40, 30]);
  requestWakeTurn();
  if (AppState.currentState === "active") return;

  // In the background: try to come to the front; if Android won't allow it, tap her shoulder.
  JarvisWake?.bringToFront();
  setTimeout(() => {
    if (AppState.currentState === "active") return;
    void (async () => {
      try {
        await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
          name: "Jarvis wake word",
          importance: AndroidImportance.HIGH,
          vibrationPattern: [0, 60, 60, 60],
        });
        await Notifications.scheduleNotificationAsync({
          content: {
            title: `Yes, Miss ${PEOPLE.her}?`,
            body: "Tap to talk to Jarvis.",
            data: { url: "/jarvis", wake: true },
          },
          trigger: { channelId: ALERT_CHANNEL },
        });
      } catch {
        /* notifications off: nothing more we can do from the background */
      }
    })();
  }, 1500);
}

/**
 * Pause the wake word while Jarvis is listening or speaking (one microphone, and his
 * own voice saying "Jarvis" mustn't wake him). Resolves once the engine has stopped.
 */
export function holdWake(on: boolean): Promise<void> {
  if (held === on) return queue;
  held = on;
  return sync();
}

let started = false;

/** Call once when the signed-in app is up. */
export function initWake() {
  if (started || !wakeAvailable) return;
  started = true;
  appActive = inUse(AppState.currentState);
  AppState.addEventListener("change", (s: AppStateStatus) => {
    appActive = inUse(s);
    void sync();
  });
  JarvisWake?.addListener("onWake", ({ score }) => {
    publish({ lastScore: score, lastHeardAt: Date.now() });
    // Testing: just record what it heard; don't wake Jarvis.
    if (testing()) {
      publish({ testScores: [score, ...state.testScores].slice(0, 12) });
      return;
    }
    void onWake();
  });
  // The detector stopped on its own (e.g. the microphone was taken away).
  JarvisWake?.addListener("onError", ({ message }) => {
    running = false;
    publish({ listening: false, error: `Wake word stopped: ${message}` });
  });
  // She pressed "Stop listening" on the notification.
  JarvisWake?.addListener("onStoppedByUser", () =>
    setWakePrefs({ background: false }),
  );
  void sync();
}

/** Bring Jarvis back to the front from the background (Android setting she can grant). */
export const overlay = {
  granted: () => (JarvisWake ? JarvisWake.canDrawOverlays() : false),
  openSettings: () => JarvisWake?.openOverlaySettings(),
};

/** What the settings sheet shows under "Diagnostics", read live from the native module. */
export function wakeDiagnostics() {
  return {
    module: !!JarvisWake,
    detecting: JarvisWake?.isDetecting() ?? false,
    service: JarvisWake?.isServiceRunning() ?? false,
    serviceError: JarvisWake?.serviceError?.() ?? null,
    lastCrash: safeLastCrash(),
    backgroundSafe,
    appActive,
    held,
  };
}

/** "Try again" from the sheet: re-run the start logic (e.g. after granting the microphone). */
export const retryWake = () => {
  mayAsk = true;
  publish({ error: "" });
  return sync();
};

/** The app's last abnormal exit, as Android recorded it (newer builds only). */
function safeLastCrash() {
  try {
    return JarvisWake?.lastCrash?.() ?? null;
  } catch {
    return null;
  }
}

/* ============================================================
   "Test my voice": shows the scores real speech gets, to tune the threshold
   ============================================================ */

/** Report anything above this while testing (the detector only reports above its threshold). */
const TEST_THRESHOLD = 0.02;
const TEST_SECONDS = 60;
let testTimer: ReturnType<typeof setTimeout> | undefined;
const testing = () => state.testUntil !== null && Date.now() < state.testUntil;

/** Restart the detector so a changed threshold takes effect. */
async function restartDetector() {
  if (running && JarvisWake) {
    running = false;
    await JarvisWake.stopDetector();
  }
  await sync();
}

/** For a minute, report every score above 0.02 instead of waking Jarvis. */
export function startWakeTest() {
  clearTimeout(testTimer);
  publish({
    testUntil: Date.now() + TEST_SECONDS * 1000,
    testScores: [],
    error: "",
  });
  void restartDetector();
  testTimer = setTimeout(() => {
    publish({ testUntil: null });
    void restartDetector();
  }, TEST_SECONDS * 1000);
}
