import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, TurboModuleRegistry } from "react-native";
import type * as HealthConnect from "react-native-health-connect";
import { api, postJSON } from "./api";
import { ageFrom } from "./body";

/**
 * Steps, distance, calories and an energy-need (TDEE) estimate from Health Connect,
 * Android's on-device health store. Google Fit, Samsung Health, watches etc. write into
 * it; we only read. (The Google Fit APIs themselves are retired at the end of 2026.)
 *
 * Health Connect is native code, so it only exists in APKs built after it was added. In
 * older APKs (which still get the same over-the-air JS) `healthSupported` is false and
 * the library is never loaded: loading it there would crash on its missing native module.
 */
export const healthSupported = Platform.OS === "android" && TurboModuleRegistry.get("HealthConnect") != null;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const hc = () => require("react-native-health-connect") as typeof HealthConnect;

const READS = ["Steps", "Distance", "ActiveCaloriesBurned", "TotalCaloriesBurned", "Weight", "Height"] as const;
const PERMISSIONS = READS.map((recordType) => ({ accessType: "read" as const, recordType }));
const HC_PACKAGE = "com.google.android.apps.healthdata";

export type HealthStatus = "unsupported" | "checking" | "needs-install" | "needs-permission" | "ready";

export type DaySummary = { steps: number; distanceKm: number; activeKcal: number; totalKcal: number; hasData: boolean };

export type Tdee =
  | { kind: "estimate"; kcal: number; bmr: number; level: string; avgSteps: number | null; age: number }
  | { kind: "missing"; need: ("weight" | "height" | "age")[] };

export type HealthData = {
  today: DaySummary;
  /** Average daily steps over the last 7 full days that have data. */
  avgSteps: number | null;
  /** Her latest weight / height logged in Health Connect, if any. */
  weightKg: number | null;
  heightCm: number | null;
};

/* ============================================================
   Connecting
   ============================================================ */

async function ensureClient(): Promise<boolean> {
  const { getSdkStatus, initialize, SdkAvailabilityStatus } = hc();
  if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE) return false;
  return initialize();
}

export async function healthStatus(): Promise<HealthStatus> {
  if (!healthSupported) return "unsupported";
  try {
    if (!(await ensureClient())) return "needs-install";
    const granted = await hc().getGrantedPermissions();
    const hasSteps = granted.some((p) => "recordType" in p && p.recordType === "Steps" && p.accessType === "read");
    return hasSteps ? "ready" : "needs-permission";
  } catch {
    return "needs-install";
  }
}

/** Shows Health Connect's permission screen. */
export async function connectHealth(): Promise<HealthStatus> {
  if (!healthSupported) return "unsupported";
  try {
    if (!(await ensureClient())) return "needs-install";
    await hc().requestPermission(PERMISSIONS);
  } catch {
    /* she closed it: the status below says what happened */
  }
  return healthStatus();
}

/** Health Connect is built into Android 14+; older phones get it from the Play Store. */
export function installHealthConnect() {
  Linking.openURL(`market://details?id=${HC_PACKAGE}`).catch(() =>
    Linking.openURL(`https://play.google.com/store/apps/details?id=${HC_PACKAGE}`).catch(() => {}),
  );
}

export function openHealthSettings() {
  try {
    hc().openHealthConnectSettings();
  } catch {
    /* not available */
  }
}

/* ============================================================
   Reading
   ============================================================ */

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const between = (start: Date, end: Date) =>
  ({ operator: "between", startTime: start.toISOString(), endTime: end.toISOString() }) as const;

/** A failed read (e.g. that permission wasn't granted) counts as no data, not an error. */
async function soft<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

async function daySummary(start: Date, end: Date): Promise<DaySummary> {
  const { aggregateRecord } = hc();
  const timeRangeFilter = between(start, end);
  const [steps, distance, active, total] = await Promise.all([
    soft(aggregateRecord({ recordType: "Steps", timeRangeFilter })),
    soft(aggregateRecord({ recordType: "Distance", timeRangeFilter })),
    soft(aggregateRecord({ recordType: "ActiveCaloriesBurned", timeRangeFilter })),
    soft(aggregateRecord({ recordType: "TotalCaloriesBurned", timeRangeFilter })),
  ]);
  return {
    steps: Math.round(steps?.COUNT_TOTAL ?? 0),
    distanceKm: distance?.DISTANCE?.inKilometers ?? 0,
    activeKcal: Math.round(active?.ACTIVE_CALORIES_TOTAL?.inKilocalories ?? 0),
    totalKcal: Math.round(total?.ENERGY_TOTAL?.inKilocalories ?? 0),
    hasData: (steps?.dataOrigins?.length ?? 0) > 0,
  };
}

async function stepsOn(start: Date, end: Date): Promise<number | null> {
  const r = await soft(hc().aggregateRecord({ recordType: "Steps", timeRangeFilter: between(start, end) }));
  return r && r.dataOrigins.length > 0 ? r.COUNT_TOTAL : null;
}

async function latestBody(now: Date): Promise<{ weightKg: number | null; heightCm: number | null }> {
  const { readRecords } = hc();
  const timeRangeFilter = between(addDays(now, -730), now);
  const [w, h] = await Promise.all([
    soft(readRecords("Weight", { timeRangeFilter, ascendingOrder: false, pageSize: 1 })),
    soft(readRecords("Height", { timeRangeFilter, ascendingOrder: false, pageSize: 1 })),
  ]);
  const kg = w?.records[0]?.weight?.inKilograms;
  const m = h?.records[0]?.height?.inMeters;
  return { weightKg: kg ? Math.round(kg * 10) / 10 : null, heightCm: m ? Math.round(m * 100) : null };
}

/**
 * TDEE = resting burn (Mifflin-St Jeor, for women: 10·kg + 6.25·cm − 5·age − 161) × an
 * activity factor from her average daily steps. An estimate, shown as one.
 */
export function estimateTdee(
  body: { weightKg?: number | null; heightCm?: number | null; birthYear?: number | null },
  avgSteps: number | null,
  now = new Date(),
): Tdee {
  const { weightKg, heightCm, birthYear } = body;
  if (!weightKg || !heightCm || !birthYear) {
    const need: ("weight" | "height" | "age")[] = [];
    if (!weightKg) need.push("weight");
    if (!heightCm) need.push("height");
    if (!birthYear) need.push("age");
    return { kind: "missing", need };
  }
  const age = ageFrom(birthYear, now);
  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
  const [factor, level] =
    avgSteps === null
      ? [1.375, "Lightly active (no step history yet)"]
      : avgSteps < 5000
        ? [1.2, "Mostly resting"]
        : avgSteps < 7500
          ? [1.375, "Lightly active"]
          : avgSteps < 10000
            ? [1.55, "Moderately active"]
            : [1.725, "Very active"];
  return { kind: "estimate", kcal: Math.round((bmr * factor) / 10) * 10, bmr: Math.round(bmr), level, avgSteps, age };
}

export async function readHealth(now = new Date()): Promise<HealthData> {
  const today0 = startOfDay(now);
  const [today, body, ...week] = await Promise.all([
    daySummary(today0, now),
    latestBody(now),
    ...Array.from({ length: 7 }, (_, i) => stepsOn(addDays(today0, -i - 1), addDays(today0, -i))),
  ]);
  const days = week.filter((s): s is number => s !== null);
  const avgSteps = days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null;
  return { today, avgSteps, weightKg: body.weightKg, heightCm: body.heightCm };
}

/* ============================================================
   Hook
   ============================================================ */

/** Status + data, refreshed whenever the screen gains focus or the app comes back. */
export function useHealth() {
  const [status, setStatus] = useState<HealthStatus>(healthSupported ? "checking" : "unsupported");
  const [data, setData] = useState<HealthData | null>(null);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (!healthSupported || busy.current) return;
    busy.current = true;
    try {
      const s = await healthStatus();
      setStatus(s);
      if (s === "ready") setData(await readHealth());
    } finally {
      busy.current = false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const connect = useCallback(async () => {
    const s = await connectHealth();
    setStatus(s);
    if (s === "ready") setData(await readHealth());
  }, []);

  return { status, data, connect, refresh };
}

/* ============================================================
   Sharing with him (only while she has it switched on)
   ============================================================ */

const SHARE_EVERY_MS = 15 * 60 * 1000;
let lastShared = 0;

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Send today's and the last 7 days' totals to his admin page. At most every 15 minutes
 * (pass force when she has just switched sharing on). Failures are quiet: next time.
 */
export async function shareHealth(
  extra: { tdeeKcal: number | null; weightKg: number | null; heightCm: number | null },
  force = false,
  now = new Date(),
) {
  if (!healthSupported) return;
  if (!force && Date.now() - lastShared < SHARE_EVERY_MS) return;
  lastShared = Date.now();
  try {
    const today0 = startOfDay(now);
    const ranges: [Date, Date][] = [[today0, now]];
    for (let i = 1; i <= 7; i++) ranges.push([addDays(today0, -i), addDays(today0, -i + 1)]);
    const sums = await Promise.all(ranges.map(([a, b]) => daySummary(a, b)));
    const days = sums.map((s, i) => ({
      day: dayKey(ranges[i][0]),
      steps: s.steps,
      distance_km: Math.round(s.distanceKm * 100) / 100,
      active_kcal: s.activeKcal,
      total_kcal: s.totalKcal || null,
      // Her body details only travel with today's row.
      ...(i === 0 ? { tdee_kcal: extra.tdeeKcal, weight_kg: extra.weightKg, height_cm: extra.heightCm } : {}),
    }));
    await postJSON("/api/health", { days });
  } catch {
    lastShared = 0; // try again next time
  }
}

/** She switched sharing off: delete everything shared so far. */
export async function stopSharingHealth(): Promise<boolean> {
  lastShared = 0;
  try {
    const res = await api("/api/health", { method: "DELETE" });
    return res.ok;
  } catch {
    return false;
  }
}
