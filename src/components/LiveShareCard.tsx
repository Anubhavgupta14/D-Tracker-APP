import { useEffect, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { buzz } from "@/lib/fx";
import { startLiveShare, stopLiveShare, useLiveShare } from "@/lib/liveShare";
import { C, useTheme } from "@/lib/theme";
import { MinusIcon, PlusIcon } from "./icons";
import { Btn, Card, Chip, Press, T } from "./ui";

const DURATIONS = [
  { label: "15 min", minutes: 15 },
  { label: "1 hour", minutes: 60 },
  { label: "2 hours", minutes: 120 },
  { label: "4 hours", minutes: 240 },
  { label: "8 hours", minutes: 480 },
];

/** Custom length: 15-minute steps, up to the server's 12-hour limit. */
const CUSTOM = { min: 15, max: 12 * 60, step: 15 };

/** "45 min", "1 hour", "2 hours", "2 h 30 min". */
function fmtDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  if (!m) return h === 1 ? "1 hour" : `${h} hours`;
  return `${h} h ${m} min`;
}

const time = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** Share live location with him for a while (Comfort Corner). */
export function LiveShareCard({ partnerName }: { partnerName: string }) {
  const live = useLiveShare();
  const [minutes, setMinutes] = useState(60);
  const [custom, setCustom] = useState(false);
  const theme = useTheme();
  const [error, setError] = useState("");
  // For "sent 2 min ago"; ticks while sharing.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (live.status !== "sharing") return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [live.status]);

  const start = async () => {
    setError("");
    buzz(12);
    try {
      await startLiveShare({ minutes, reason: "share" });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (live.status === "sharing" && live.share) {
    const sos = live.share.reason === "sos";
    const sent = live.lastSentAt ? Math.max(0, Math.round((now - live.lastSentAt) / 60_000)) : null;
    return (
      <Card pad={18} style={styles.on}>
        <View style={styles.row}>
          <View style={styles.dot} />
          <View style={{ flex: 1 }}>
            <T weight={700} size={15}>
              {sos ? "Help mode is sharing your location" : `Sharing your location with ${partnerName}`}
            </T>
            <T size={13} soft>
              {sos ? "Until you say you're safe" : `Until ${time(live.share.endsAt)}`}
              {sent === null ? " · sending the first update…" : ` · last sent ${sent === 0 ? "just now" : `${sent} min ago`}`}
            </T>
          </View>
        </View>
        {!sos && (
          <Btn kind="soft" style={{ marginTop: 14 }} onPress={() => void stopLiveShare()}>
            Stop sharing
          </Btn>
        )}
      </Card>
    );
  }

  const blocked = /Settings/.test(error);
  return (
    <Card pad={18}>
      <View style={styles.row}>
        <T size={26}>📍</T>
        <View style={{ flex: 1 }}>
          <T weight={700} size={15}>
            Share live location
          </T>
          <T size={13} soft>
            {`${partnerName} can see where you are until it ends, even with your screen off. Stop anytime.`}
          </T>
        </View>
      </View>
      <View style={styles.chips}>
        {DURATIONS.map((d) => (
          <Chip
            key={d.minutes}
            pressed={!custom && minutes === d.minutes}
            onPress={() => {
              setCustom(false);
              setMinutes(d.minutes);
            }}
          >
            {d.label}
          </Chip>
        ))}
        <Chip pressed={custom} onPress={() => setCustom(true)}>
          Custom
        </Chip>
      </View>
      {custom && (
        <View style={styles.custom}>
          <Press
            style={styles.round}
            onPress={() => setMinutes((m) => Math.max(CUSTOM.min, m - CUSTOM.step))}
            disabled={minutes <= CUSTOM.min}
            accessibilityLabel="15 minutes less"
          >
            <MinusIcon size={20} />
          </Press>
          <T v="display" size={26} color={theme.accent} style={{ minWidth: 130, textAlign: "center" }}>
            {fmtDuration(minutes)}
          </T>
          <Press
            style={styles.round}
            onPress={() => setMinutes((m) => Math.min(CUSTOM.max, m + CUSTOM.step))}
            disabled={minutes >= CUSTOM.max}
            accessibilityLabel="15 minutes more"
          >
            <PlusIcon size={20} />
          </Press>
        </View>
      )}
      {error ? (
        <T size={13} weight={600} color={C.berry} style={{ marginTop: 10 }}>
          {error}
        </T>
      ) : null}
      {blocked ? (
        <Btn kind="soft" style={{ marginTop: 12 }} onPress={() => void Linking.openSettings()}>
          Open settings
        </Btn>
      ) : (
        <Btn style={{ marginTop: 14 }} disabled={live.status === "starting"} onPress={() => void start()}>
          {live.status === "starting" ? "Starting…" : `Share for ${fmtDuration(minutes)}`}
        </Btn>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  on: { borderColor: "rgba(47,158,110,0.35)" },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#2f9e6e" },
  custom: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 14 },
  // Same as the Stepper's round buttons in ui.tsx.
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.card,
    borderWidth: 1.5,
    borderColor: C.line,
  },
});
