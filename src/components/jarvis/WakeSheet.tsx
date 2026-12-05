import { useEffect, useState } from "react";
import { PermissionsAndroid, StyleSheet, Switch, View } from "react-native";
import {
  backgroundSafe,
  overlay,
  retryWake,
  setWakePrefs,
  startWakeTest,
  useWake,
  wakeDiagnostics,
} from "@/lib/jarvis/wake";
import { C, useTheme } from "@/lib/theme";
import { Sheet } from "../Sheet";
import { Btn, T } from "../ui";

/** Settings for the "Hey Jarvis" wake word (opened from the 👂 button on the Jarvis tab). */
export function WakeSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { prefs, listening, error } = useWake();
  // Re-read when the sheet opens (she may have just granted it in Settings).
  const [canOverlay, setCanOverlay] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setCanOverlay(overlay.granted());
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow="Wake word"
      title="Say “Hey Jarvis”"
    >
      <View style={{ gap: 16 }}>
        <Row
          title="Wake me with my name"
          sub="Say “Hey Jarvis” and I'll start listening, then do what you ask. Listening for my name happens on the phone; nothing is sent until you speak to me."
          on={prefs.enabled}
          onChange={(v) => setWakePrefs({ enabled: v })}
          color={theme.accent}
        />
        <Row
          title="Even when the app is closed"
          sub={
            backgroundSafe
              ? "Keeps a small “Jarvis is listening” notification. Uses a little battery. After the phone restarts, open Jarvis once to switch it back on."
              : "Needs the newest version of the app (a fresh install). Comes with the next build."
          }
          on={prefs.background && backgroundSafe}
          disabled={!prefs.enabled || !backgroundSafe}
          onChange={(v) => setWakePrefs({ background: v })}
          color={theme.accent}
        />

        {prefs.background && !canOverlay && (
          <View style={styles.tip}>
            <T size={13} style={{ lineHeight: 19 }}>
              So I can open myself when you call me from another app, allow{" "}
              <T size={13} weight={700}>
                Display over other apps
              </T>{" "}
              for Jarvis. Without it, I&apos;ll send a “Tap to talk”
              notification instead.
            </T>
            <Btn
              small
              kind="soft"
              style={{ marginTop: 10, alignSelf: "flex-start" }}
              onPress={() => overlay.openSettings()}
            >
              Open settings
            </Btn>
          </View>
        )}

        <T size={12} soft>
          {prefs.enabled
            ? listening
              ? "👂 Listening for “Hey Jarvis”"
              : "Paused (I'm busy, or the app is closed)"
            : "Off"}
        </T>
        {!!error && (
          <T size={13} weight={600} color={C.berry}>
            {error}
          </T>
        )}
        <Diagnostics open={open} />
      </View>
    </Sheet>
  );
}

/** Live status, to see why "Hey Jarvis" isn't waking (refreshes every second while open). */
function Diagnostics({ open }: { open: boolean }) {
  const { lastScore, lastHeardAt, error, testUntil, testScores } = useWake();
  const [d, setD] = useState(wakeDiagnostics);
  const [mic, setMic] = useState<boolean | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!open) return;
    const read = () => {
      setD(wakeDiagnostics());
      setNow(Date.now());
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)
        .then(setMic)
        .catch(() => setMic(null));
    };
    read();
    const t = setInterval(read, 1000);
    return () => clearInterval(t);
  }, [open]);

  const line = (ok: boolean | null, label: string, value: string) => (
    <T size={12} style={{ lineHeight: 19 }}>
      {`${ok === null ? "•" : ok ? "✅" : "❌"} ${label}: ${value}`}
    </T>
  );
  return (
    <View style={styles.diag}>
      <T size={12} weight={700} soft style={{ marginBottom: 4 }}>
        DIAGNOSTICS
      </T>
      {line(
        d.module,
        "Wake-word engine in this app",
        d.module ? "yes" : "no (needs the new APK)",
      )}
      {line(
        mic,
        "Microphone permission",
        mic === null ? "checking…" : mic ? "allowed" : "not allowed",
      )}
      {line(d.appActive, "App open", d.appActive ? "yes" : "no")}
      {line(!d.held, "Paused for Jarvis talking", d.held ? "yes" : "no")}
      {line(d.detecting, "Detector listening", d.detecting ? "yes" : "no")}
      {line(
        d.serviceError ? false : null,
        "Background service",
        !d.backgroundSafe
          ? "needs the newest app version"
          : d.service
            ? "running"
            : d.serviceError
              ? `refused: ${d.serviceError}`
              : "off",
      )}
      {line(
        lastScore !== null,
        "Last heard",
        lastScore !== null && lastHeardAt
          ? `score ${lastScore.toFixed(2)} at ${new Date(lastHeardAt).toLocaleTimeString("en-IN")}`
          : "nothing yet",
      )}
      {!!error && line(false, "Error", error)}
      {d.lastCrash && (
        <View style={{ marginTop: 6 }}>
          <T size={12} weight={700}>
            {`Last crash (${d.lastCrash.kind}, ${new Date(d.lastCrash.at).toLocaleString("en-IN")})`}
          </T>
          <T size={11} soft selectable style={{ marginTop: 2, lineHeight: 16 }}>
            {[d.lastCrash.description, d.lastCrash.details]
              .filter(Boolean)
              .join("\n")
              .slice(0, 1200) || "no details"}
          </T>
        </View>
      )}
      {testUntil !== null ? (
        <View style={styles.test}>
          <T size={12} weight={700}>
            {`🎙️ Testing… say “Hey Jarvis” a few times (${Math.max(0, Math.ceil((testUntil - now) / 1000))} s left)`}
          </T>
          <T size={12} style={{ marginTop: 4 }}>
            {testScores.length
              ? `Heard: ${testScores.map((x) => x.toFixed(2)).join(", ")}  ·  best ${Math.max(...testScores).toFixed(2)}`
              : "Nothing above 0.02 yet."}
          </T>
          <T size={11} soft style={{ marginTop: 4 }}>
            It wakes at 0.50. Send Anubhav a screenshot of these numbers.
          </T>
        </View>
      ) : (
        testScores.length > 0 && (
          <T size={12} style={{ marginTop: 6 }}>
            {`Last test: ${testScores.map((x) => x.toFixed(2)).join(", ")}  ·  best ${Math.max(...testScores).toFixed(2)}`}
          </T>
        )
      )}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        <Btn small kind="soft" onPress={() => startWakeTest()}>
          Test my voice
        </Btn>
        <Btn small kind="soft" onPress={() => void retryWake()}>
          Try again
        </Btn>
      </View>
    </View>
  );
}

function Row({
  title,
  sub,
  on,
  onChange,
  disabled,
  color,
}: {
  title: string;
  sub: string;
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  color: string;
}) {
  return (
    <View style={[styles.row, disabled && { opacity: 0.45 }]}>
      <View style={{ flex: 1 }}>
        <T size={15} weight={700}>
          {title}
        </T>
        <T size={12} soft style={{ marginTop: 2, lineHeight: 17 }}>
          {sub}
        </T>
      </View>
      <Switch
        value={on}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ false: C.line, true: color }}
        thumbColor="#fff"
        accessibilityLabel={title}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  tip: { backgroundColor: C.bg, borderRadius: 16, padding: 14 },
  diag: { backgroundColor: C.bg, borderRadius: 16, padding: 14 },
  test: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 10,
    marginTop: 8,
  },
});
