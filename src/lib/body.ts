import { File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import { PEOPLE } from "./config";

/**
 * Her weight, height and age for the TDEE estimate, as she typed them in the app.
 * Kept only on this phone (body.json), never sent anywhere. Age is stored as a birth
 * year (worked out with her birthday from config), so it goes up by itself each year.
 */
export interface Body {
  weightKg?: number;
  heightCm?: number;
  birthYear?: number;
  savedAt?: string;
}

export const BODY_LIMITS = {
  age: { min: 13, max: 100 },
  heightCm: { min: 120, max: 220 },
  weightKg: { min: 30, max: 250 },
};

function file(): File | null {
  try {
    return new File(Paths.document, "body.json");
  } catch {
    return null;
  }
}

function read(): Body {
  try {
    const f = file();
    return f?.exists ? (JSON.parse(f.textSync()) as Body) : {};
  } catch {
    return {};
  }
}

let body: Body = read();
const listeners = new Set<() => void>();

export function saveBody(next: Body) {
  body = { ...next, savedAt: new Date().toISOString() };
  listeners.forEach((l) => l());
  try {
    const f = file();
    if (!f) return;
    if (!f.exists) f.create({ intermediates: true });
    f.write(JSON.stringify(body)).catch(() => {});
  } catch {
    /* kept in memory for this session at least */
  }
}

export function useBody(): Body {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => body,
    () => body,
  );
}

const hadBirthday = (now: Date) => {
  const { month, day } = PEOPLE.herBirthday;
  return now.getMonth() + 1 > month || (now.getMonth() + 1 === month && now.getDate() >= day);
};

/** Her age today from a birth year. */
export const ageFrom = (birthYear: number, now = new Date()) => now.getFullYear() - birthYear - (hadBirthday(now) ? 0 : 1);

/** The birth year that makes her `age` today. */
export const birthYearFor = (age: number, now = new Date()) => now.getFullYear() - age - (hadBirthday(now) ? 0 : 1);
