import { StyleSheet, View } from "react-native";
import { HER_BODY } from "@/lib/config";
import { installHealthConnect, openHealthSettings, useHealth, type HealthData } from "@/lib/health";
import { C, useTheme } from "@/lib/theme";
import { Btn, Card, Eyebrow, Press, T } from "./ui";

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
  const { today, tdee } = data;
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
        <T size={12} weight={700} color={theme.accentInk}>
          DAILY ENERGY NEED (TDEE)
        </T>
        {tdee.kind === "estimate" ? (
          <>
            <T v="display" size={24} color={theme.accentInk} style={{ marginTop: 2 }}>
              ≈ {fmt(tdee.kcal)} kcal/day
            </T>
            <T size={12} color={theme.accentInk} style={{ marginTop: 2, opacity: 0.85, lineHeight: 17 }}>
              {tdee.level}
              {tdee.avgSteps !== null ? ` · ${fmt(tdee.avgSteps)} steps/day this week` : ""} · resting burn{" "}
              {fmt(tdee.bmr)} kcal
            </T>
          </>
        ) : (
          <T size={13} color={theme.accentInk} style={{ marginTop: 4, lineHeight: 18 }}>
            {tdee.need.some((n) => n !== "birth year")
              ? `Add your ${tdee.need.filter((n) => n !== "birth year").join(" and ")} in Health Connect (or Google Fit) to see this.`
              : "Almost there: your birth year isn't set in the app yet."}
          </T>
        )}
      </View>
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
});
