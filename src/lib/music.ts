import { Linking } from "react-native";
import { api } from "./api";

/**
 * Music through his Spotify account (the server holds it; she never signs in to Spotify).
 * See d-tracker /api/music for what each call does.
 */

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  image: string | null;
  url: string;
  uri: string;
  durationMs: number;
}

export interface NowPlaying {
  track: Track;
  isPlaying: boolean;
  progressMs: number;
  /** Server time the progress was read. */
  at: number;
}

export interface MusicToday {
  /** His dedications to her, newest first: [0] is her song of the day. */
  forHer: { track: Track; addedAt: string | null }[];
  /** The playlist those come from (name, Spotify link, song count). */
  forHerPlaylist?: { name: string; url: string | null; total: number } | null;
  /** What he played in the last 24 hours, most recent first. */
  recent: { track: Track; lastPlayedAt: string; plays: number }[];
  now: NowPlaying | null;
  /** Parts the server couldn't load, with Spotify's reason (e.g. { forHer: "..." }). */
  problems?: Record<string, string>;
}

export interface Dedication {
  id: number;
  track_id: string;
  title: string;
  artist: string;
  image: string | null;
  note: string | null;
  created_at: string;
}

export class MusicError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await api(path, init);
  const json = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new MusicError(json.error ?? `Something went wrong (${res.status}).`, json.code);
  return json as T;
}

const post = <T>(body: Record<string, unknown>) => call<T>("/api/music", { method: "POST", body: JSON.stringify(body) });

export const music = {
  today: () => call<MusicToday>("/api/music?view=today"),
  now: () => call<{ now: NowPlaying | null }>("/api/music?view=now"),
  search: (q: string) => call<{ tracks: Track[] }>(`/api/music?view=search&q=${encodeURIComponent(q)}`),
  ours: () => call<{ ours: { track: Track; addedAt: string | null }[]; fromHer: Dedication[] }>("/api/music?view=ours"),
  save: (trackId: string) => post<{ ok: true }>({ action: "save", trackId }),
  dedicate: (trackId: string, note?: string) => post<{ ok: true; emailed: boolean }>({ action: "dedicate", trackId, note }),
  queue: (trackId: string) => post<{ ok: true }>({ action: "queue", trackId }),
};

/** Open a song in her Spotify app (falls back to the web player / store page). */
export function playOnSpotify(t: { id?: string; url?: string; uri?: string }) {
  const web = t.url ?? (t.id ? `https://open.spotify.com/track/${t.id}` : undefined);
  const app = t.uri ?? (t.id ? `spotify:track:${t.id}` : undefined);
  const openWeb = () => (web ? Linking.openURL(web).catch(() => {}) : undefined);
  if (app) void Linking.openURL(app).catch(openWeb);
  else void openWeb();
}

export const fmtDuration = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** "today", "yesterday", "3 days ago". */
export function daysAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(new Date(now)) - start(d)) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}
