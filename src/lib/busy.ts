import { api } from "./api";

/**
 * Her "busy" status: a Jarvis status that Anubhav sees on his page (not the phone's
 * Do Not Disturb). It ends by itself at `until`, or when she turns it off.
 */
export interface BusyStatus {
  busy: boolean;
  /** ISO time it ends; null while busy = until she turns it off. */
  until: string | null;
  note: string | null;
  since: string | null;
}

async function call(init?: RequestInit): Promise<BusyStatus> {
  const res = await api("/api/status", init);
  const json = (await res.json().catch(() => ({}))) as BusyStatus & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Something went wrong (${res.status}).`);
  return json;
}

export const busy = {
  get: () => call(),
  /** minutes: how long; null = until she turns it off. */
  set: (minutes: number | null, note?: string) =>
    call({ method: "POST", body: JSON.stringify({ busy: true, minutes, note }) }),
  clear: () => call({ method: "POST", body: JSON.stringify({ busy: false }) }),
};
