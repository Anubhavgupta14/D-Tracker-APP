import { useEffect, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { ageFrom, birthYearFor, BODY_LIMITS, saveBody, useBody, type Body } from "@/lib/body";
import { HER_BODY } from "@/lib/config";
import { buzz } from "@/lib/fx";
import {
  estimateTdee,
  installHealthConnect,
  openHealthSettings,
  shareHealth,
  stopSharingHealth,
  useHealth,
  type HealthData,
} from "@/lib/health";
import { useAppState } from "@/lib/store";
import { C, useTheme } from "@/lib/theme";
import { Sheet } from "./Sheet";
import { Btn, Card, Eyebrow, Field, Press, T } from "./ui";

const fmt = (n: number) => Math.round(n).toLocaleString("en-IN");

/**
 * Today's steps, distance and calories from Health Connect, plus her estimated daily
 * energy need (TDEE). Hidden on APKs built before Health Connect was added.
 */
export function MovementCard() {
  const { status, data, connect } = useHealth();
  if (status === "unsupported" || status === "checking") return null;

  return (
    <Card>
      <View style={styles.rowBetween}>
        <Eyebrow>Today&apos;s movement</Eyebrow>
        {status === "ready" && (
          <Press onPress={openHealthSettings} accessibilityRole="button" accessibilityLabel="Health Connect settings">
            <T size={11} weight={600} soft>
              Health Connect ›
            </T>
          </Press>
        )}
      </View>

      {status === "ready" && data ? (
        <Stats data={data} />
      ) : status === "needs-install" ? (
        <Connect
          text="Your steps and calories live in Health Connect. It's free from Google; install it once and come back."
          button="Get Health Connect"
          onPress={installHealthConnect}
        />
      ) : (
        <Connect
          text="See your steps, calories and daily energy need right here. Jarvis only reads them, never changes anything."
          button="Connect Health Connect"
          onPress={() => void connect()}
        />
      )}
    </Card>
  );
}

function Connect({ text, button, onPress }: { text: string; button: string; onPress: () => void }) {
  return (
    <View>
      <T size={14} soft style={{ marginTop: 8, lineHeight: 20 }}>
        {text}
      </T>
      <Btn kind="soft" small onPress={onPress} style={{ marginTop: 14, alignSelf: "flex-start" }}>
        {`👟 ${button}`}
      </Btn>
    </View>
  );
}

function Stats({ data }: { data: HealthData }) {
  const theme = useTheme();
  const body = useBody();
  const [editing, setEditing] = useState(false);
  const { today } = data;
  // What she typed in wins; then Health Connect; then the defaults in config.
  const weightKg = body.weightKg ?? data.weightKg ?? HER_BODY.weightKg;
  const heightCm = body.heightCm ?? data.heightCm ?? HER_BODY.heightCm;
  const birthYear = body.birthYear ?? HER_BODY.birthYear;
  const tdee = estimateTdee({ weightKg, heightCm, birthYear }, data.avgSteps);
  const tdeeKcal = tdee.kind === "estimate" ? tdee.kcal : null;
  const sharing = body.shareWithHim === true;

  // While she shares, keep his page up to date (throttled inside shareHealth).
  useEffect(() => {
    if (sharing) void shareHealth({ tdeeKcal, weightKg: weightKg ?? null, heightCm: heightCm ?? null });
  }, [sharing, data, tdeeKcal, weightKg, heightCm]);

  const setSharing = (on: boolean) => {
    buzz(8);
    saveBody({ ...body, shareWithHim: on });
    if (on) void shareHealth({ tdeeKcal, weightKg: weightKg ?? null, heightCm: heightCm ?? null }, true);
    else void stopSharingHealth();
  };
  const goal = HER_BODY.stepGoal;
  const progress = Math.min(1, today.steps / goal);

  return (
    <View>
      <View style={styles.stepsRow}>
        <T v="display" size={34} style={{ lineHeight: 40 }}>
          {fmt(today.steps)}
        </T>
        <T size={13} soft style={{ marginBottom: 6 }}>
          / {fmt(goal)} steps
        </T>
      </View>
      <View style={[styles.track, { backgroundColor: theme.accentSoft }]}>
        <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: theme.accent }]} />
      </View>
      {!today.hasData && (
        <T size={12} soft style={{ marginTop: 8, lineHeight: 17 }}>
          No steps recorded yet today. If that&apos;s wrong, check that Google Fit (or your step app) syncs to
          Health Connect.
        </T>
      )}

      <View style={styles.tiles}>
        <Tile label="Distance" value={`${today.distanceKm.toFixed(1)} km`} />
        <Tile label="Active" value={`${fmt(today.activeKcal)} kcal`} />
        <Tile label="Burned so far" value={today.totalKcal ? `${fmt(today.totalKcal)} kcal` : "—"} />
      </View>

      <View style={[styles.tdee, { backgroundColor: theme.accentSoft }]}>
        <View style={styles.rowBetween}>
          <T size={12} weight={700} color={theme.accentInk}>
            DAILY ENERGY NEED (TDEE)
          </T>
          {tdee.kind === "estimate" && (
            <Press onPress={() => setEditing(true)} accessibilityRole="button" accessibilityLabel="Edit your details">
              <T size={12} weight={700} color={theme.accentInk} style={{ textDecorationLine: "underline" }}>
                Edit
              </T>
            </Press>
          )}
        </View>
        {tdee.kind === "estimate" ? (
          <>
            <T v="display" size={24} color={theme.accentInk} style={{ marginTop: 2 }}>
              {`≈ ${fmt(tdee.kcal)} kcal/day`}
            </T>
            <T size={12} color={theme.accentInk} style={{ marginTop: 2, opacity: 0.85, lineHeight: 17 }}>
              {`${tdee.level}${tdee.avgSteps !== null ? ` · ${fmt(tdee.avgSteps)} steps/day this week` : ""} · resting burn ${fmt(tdee.bmr)} kcal`}
            </T>
            <T size={11} color={theme.accentInk} style={{ marginTop: 4, opacity: 0.7 }}>
              {`Based on ${weightKg} kg · ${heightCm} cm · ${tdee.age} yrs`}
            </T>
          </>
        ) : (
          <>
            <T size={13} color={theme.accentInk} style={{ marginTop: 4, lineHeight: 18 }}>
              {`Add your ${tdee.need.join(", ")} to see how much energy your body needs each day.`}
            </T>
            <Btn small onPress={() => setEditing(true)} style={{ marginTop: 10, alignSelf: "flex-start" }}>
              Add your details
            </Btn>
          </>
        )}
      </View>

      <ShareRow on={sharing} onChange={setSharing} />

      <BodySheet
        open={editing}
        onClose={() => setEditing(false)}
        initial={{ weightKg: weightKg ?? undefined, heightCm: heightCm ?? undefined, birthYear: birthYear ?? undefined }}
      />
    </View>
  );
}

/* ---------- Sharing with him (her choice, off by default) ---------- */

function ShareRow({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const theme = useTheme();
  const him = useAppState().settings.partnerName;
  return (
    <View style={styles.shareRow}>
      <View style={{ flex: 1 }}>
        <T size={14} weight={700}>
          {`Share with ${him}`}
        </T>
        <T size={12} soft style={{ marginTop: 2, lineHeight: 17 }}>
          {on
            ? `${him} sees your daily steps, calories and energy need. Turn off anytime; that deletes what was shared.`
            : `Let ${him} see your daily steps, calories and energy need on his page.`}
        </T>
      </View>
      <Switch
        value={on}
        onValueChange={onChange}
        trackColor={{ false: C.line, true: theme.accent }}
        thumbColor="#fff"
        accessibilityLabel={`Share my movement with ${him}`}
      />
    </View>
  );
}

/* ---------- Her details for the TDEE (kept on this phone) ---------- */

function BodySheet({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: Body }) {
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [age, setAge] = useState("");
  const [err, setErr] = useState("");
  // Fill the form from the current values each time it opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setWeight(initial.weightKg ? String(initial.weightKg) : "");
      setHeight(initial.heightCm ? String(initial.heightCm) : "");
      setAge(initial.birthYear ? String(ageFrom(initial.birthYear)) : "");
      setErr("");
    }
  }

  const save = () => {
    const w = Number(weight.replace(",", "."));
    const h = Number(height.replace(",", "."));
    const a = Number(age);
    const L = BODY_LIMITS;
    if (!(w >= L.weightKg.min && w <= L.weightKg.max)) return setErr(`Weight should be between ${L.weightKg.min} and ${L.weightKg.max} kg.`);
    if (!(h >= L.heightCm.min && h <= L.heightCm.max)) return setErr(`Height should be between ${L.heightCm.min} and ${L.heightCm.max} cm.`);
    if (!(Number.isInteger(a) && a >= L.age.min && a <= L.age.max)) return setErr(`Age should be a whole number between ${L.age.min} and ${L.age.max}.`);
    saveBody({ weightKg: Math.round(w * 10) / 10, heightCm: Math.round(h), birthYear: birthYearFor(a) });
    buzz(12);
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} eyebrow="Your details" title="For your energy need">
      <View style={{ gap: 14 }}>
        <Labeled label="Weight (kg)">
          <Field value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="e.g. 56" maxLength={5} />
        </Labeled>
        <Labeled label="Height (cm)">
          <Field value={height} onChangeText={setHeight} keyboardType="number-pad" placeholder="e.g. 160" maxLength={3} />
        </Labeled>
        <Labeled label="Age">
          <Field value={age} onChangeText={setAge} keyboardType="number-pad" placeholder="e.g. 25" maxLength={3} />
        </Labeled>
        {!!err && (
          <T size={13} weight={600} color={C.berry}>
            {err}
          </T>
        )}
        <Btn onPress={save}>Save</Btn>
        <T size={12} soft center style={{ lineHeight: 17 }}>
          Saved only on this phone. Your age goes up by itself on your birthday.
        </T>
      </View>
    </Sheet>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <T size={13} weight={700}>
        {label}
      </T>
      {children}
    </View>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.tile}>
      <T size={11} weight={600} soft>
        {label}
      </T>
      <T size={15} weight={700} style={{ marginTop: 2 }}>
        {value}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  stepsRow: { flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 8 },
  track: { height: 10, borderRadius: 5, marginTop: 8, overflow: "hidden" },
  fill: { height: 10, borderRadius: 5 },
  tiles: { flexDirection: "row", gap: 8, marginTop: 14 },
  tile: { flex: 1, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 10, backgroundColor: C.bg },
  tdee: { borderRadius: 16, padding: 14, marginTop: 12 },
  shareRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.line },
});
