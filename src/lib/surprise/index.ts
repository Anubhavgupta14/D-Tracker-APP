import { File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";
import type { PhotoGrid } from "./portrait";

/* ============================================================
   The photo (optional: only present once it's been embedded)
   ============================================================ */

/**
 * photo.local.ts is gitignored (see scripts/embed-portrait.js). Metro treats a
 * require inside try/catch as optional, so the app still builds without it;
 * the gift just doesn't appear.
 */
function loadPhoto(): PhotoGrid | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("./photo.local") as { PHOTO?: Partial<PhotoGrid> };
    const p = mod.PHOTO;
    return p && typeof p.rgb === "string" && typeof p.cols === "number" && typeof p.rows === "number"
      ? (p as PhotoGrid)
      : null;
  } catch {
    return null;
  }
}

export const PORTRAIT_PHOTO = loadPhoto();
export const hasPortrait = PORTRAIT_PHOTO !== null;

/* ============================================================
   "Has she unwrapped it yet?" (kept on the phone)
   ============================================================ */

function stateFile(): File | null {
  try {
    return new File(Paths.document, "surprise.json");
  } catch {
    return null;
  }
}

function readOpened(): boolean {
  try {
    const f = stateFile();
    return f?.exists ? JSON.parse(f.textSync()).opened === true : false;
  } catch {
    return false;
  }
}

let opened = readOpened();
const listeners = new Set<() => void>();

export function markSurpriseOpened() {
  if (opened) return;
  opened = true;
  listeners.forEach((l) => l());
  try {
    const f = stateFile();
    if (!f) return;
    if (!f.exists) f.create({ intermediates: true });
    f.write(JSON.stringify({ opened: true, at: new Date().toISOString() })).catch(() => {});
  } catch {
    /* it'll just show the gift again next launch */
  }
}

/** True once she has opened the gift; from then on the portrait lives in Comfort Corner. */
export function useSurpriseOpened(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => opened,
    () => opened,
  );
}
