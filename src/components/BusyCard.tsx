import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { busy, type BusyStatus } from "@/lib/busy";
import { buzz } from "@/lib/fx";
import { C, useTheme } from "@/lib/theme";
import { Btn, Card, Chip, T } from "./ui";

const DURATIONS: { label: string; minutes: number | null }[] = [
  { label: "1 hour", minutes: 60 },
  { label: "2 hours", minutes: 120 },
  { label: "4 hours", minutes: 240 },
  { label: "Until I'm free", minutes: null },
];
const NOTES = ["With patients 🩺", "In a session", "Studying 📚", "Sleeping 😴"];

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/**
 * Her "busy" status on Today: a Jarvis status he sees on his page (not the phone's Do Not
 * Disturb). Pick how long (and optionally why); it turns itself off when the time is up.
 */
export function BusyCard({ him }: { him: string }) {
  const theme = useTheme();
  const [status, setStatus] = useState<BusyStatus | null>(null);
  const [minutes, setMinutes] = useState<number | null>(60);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      busy
        .get()
        .then((s) => alive && setStatus(s))
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, []),
  );

  const run = async (p: Promise<BusyStatus>) => {
    setSaving(true);
    setErr("");
    try {
      setStatus(await p);
      buzz(10);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (!status) return null;

  if (status.busy) {
    return (
      <Card style={[styles.on, { borderColor: C.berry }]}>
        <View style={styles.row}>
          <View style={[styles.dot, { backgroundColor: C.berry }]} />
          <View style={{ flex: 1 }}>
            <T weight={700} size={16}>
              {`You're busy${status.note ? ` · ${status.note}` : ""}`}
            </T>
            <T size={13} soft>
              {`${status.until ? `Until ${time(status.until)}` : "Until you turn it off"} · ${him} can see it`}
            </T>
          </View>
        </View>
        {!!err && (
          <T size={13} weight={600} color={C.berry} style={{ marginTop: 8 }}>
            {err}
          </T>
        )}
        <Btn kind="soft" style={{ marginTop: 14 }} disabled={saving} onPress={() => void run(busy.clear())}>
          {saving ? "Saving…" : "I'm free now"}
        </Btn>
      </Card>
    );
  }

  return (
    <Card>
      <View style={styles.row}>
        <View style={[styles.dot, { backgroundColor: C.mint }]} />
        <View style={{ flex: 1 }}>
          <T weight={700} size={16}>
            You&apos;re available
          </T>
          <T size={13} soft>
            {`Busy? Let ${him} know so he doesn't worry when you don't reply.`}
          </T>
        </View>
      </View>
      <View style={styles.chips}>
        {DURATIONS.map((d) => (
          <Chip key={d.label} pressed={minutes === d.minutes} onPress={() => setMinutes(d.minutes)}>
            {d.label}
          </Chip>
        ))}
      </View>
      <View style={styles.chips}>
        {NOTES.map((n) => (
          <Chip key={n} pressed={note === n} onPress={() => setNote(note === n ? null : n)}>
            {n}
          </Chip>
        ))}
      </View>
      {!!err && (
        <T size={13} weight={600} color={C.berry} style={{ marginTop: 8 }}>
          {err}
        </T>
      )}
      <Btn
        style={{ marginTop: 14, backgroundColor: theme.accent }}
        disabled={saving}
        onPress={() => void run(busy.set(minutes, note ?? undefined))}
      >
        {saving ? "Saving…" : "🔴 I'm busy"}
      </Btn>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  on: { borderWidth: 1.5 },
});
