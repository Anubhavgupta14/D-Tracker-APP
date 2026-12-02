import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from "react-native";
import { buzz } from "@/lib/fx";
import {
  daysAgo,
  fmtDuration,
  music,
  MusicError,
  playOnSpotify,
  type Dedication,
  type MusicToday,
  type NowPlaying,
  type Track,
} from "@/lib/music";
import { useAppState } from "@/lib/store";
import { C, useTheme } from "@/lib/theme";
import { Screen } from "../Screen";
import { Sheet } from "../Sheet";
import {
  Btn,
  Card,
  Eyebrow,
  Field,
  Press,
  Reveal,
  SectionTitle,
  T,
} from "../ui";

const SPOTIFY_GREEN = "#1DB954";
const NOW_POLL_MS = 10_000;

/**
 * The "Us" tab: music through his Spotify. Her song of the day (what he dedicated),
 * Us Space (what he's playing right now, live), his last 24 hours of listening, search
 * (play, save to their playlist, dedicate to him, queue on his Spotify) and their songs.
 */
export function UsView() {
  const { settings } = useAppState();
  const him = settings.partnerName;
  const [today, setToday] = useState<MusicToday | null>(null);
  const [error, setError] = useState<MusicError | null>(null);
  const [ours, setOurs] = useState<{
    ours: { track: Track; addedAt: string | null }[];
    fromHer: Dedication[];
  } | null>(null);
  const [oursError, setOursError] = useState("");
  const [toast, setToast] = useState("");
  const [dedicating, setDedicating] = useState<Track | null>(null);

  // Keep the search box (and its results) above the keyboard: scroll it to the top.
  const scroller = useRef<ScrollViewInstance>(null);
  const searchY = useRef(0);
  const showSearch = useCallback(() => {
    // After the keyboard has opened and the screen has shrunk to fit above it.
    setTimeout(
      () =>
        scroller.current?.scrollTo({
          y: Math.max(0, searchY.current - 12),
          animated: true,
        }),
      250,
    );
  }, []);

  const load = useCallback(async () => {
    try {
      const [t, o] = await Promise.all([
        music.today(),
        music.ours().catch((e: Error) => {
          setOursError(e.message);
          return null;
        }),
      ]);
      setToday(t);
      if (o) {
        setOurs(o);
        setOursError("");
      }
      setError(null);
    } catch (e) {
      setError(
        e instanceof MusicError ? e : new MusicError((e as Error).message),
      );
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const say = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? "" : t)), 3500);
  };

  const act = async (what: "save" | "queue", t: Track) => {
    buzz(10);
    try {
      if (what === "save") {
        await music.save(t.id);
        say(`Saved “${t.title}” to your playlist 💞`);
        void music
          .ours()
          .then(setOurs)
          .catch(() => {});
      } else {
        await music.queue(t.id);
        say(`“${t.title}” plays next on ${him}'s Spotify 🎧`);
      }
    } catch (e) {
      say((e as Error).message);
    }
  };

  if (error?.code === "not_connected") {
    return (
      <Screen contentContainerStyle={{ gap: 24 }}>
        <Header him={him} />
        <Card>
          <T size={30}>🎧</T>
          <T v="display" size={20} style={{ marginTop: 8 }}>
            Almost ready
          </T>
          <T size={14} soft style={{ marginTop: 6, lineHeight: 20 }}>
            {him} needs to connect his Spotify once. Then his songs for you,
            what he&apos;s listening to, and your playlist all show up here.
          </T>
        </Card>
      </Screen>
    );
  }

  const sotd = today?.forHer[0];
  return (
    <>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Screen ref={scroller} contentContainerStyle={{ gap: 24 }}>
          <Header him={him} />

          {!today && !error && (
            <ActivityIndicator color={C.berry} style={{ marginTop: 40 }} />
          )}
          {error && (
            <Card>
              <T size={14} soft>
                {error.message}
              </T>
              <Btn
                kind="soft"
                small
                style={{ marginTop: 12, alignSelf: "flex-start" }}
                onPress={() => void load()}
              >
                Try again
              </Btn>
            </Card>
          )}

          {today && (
            <Reveal delay={60}>
              <SongOfTheDay
                song={sotd}
                him={him}
                problem={today.problems?.forHer}
              />
            </Reveal>
          )}

          {today && (
            <Reveal delay={120}>
              <UsSpace initial={today.now} him={him} />
            </Reveal>
          )}

          {today && today.forHer.length > 0 && (
            <Reveal delay={150}>
              <ForHerPlaylist
                songs={today.forHer}
                playlist={today.forHerPlaylist ?? null}
                him={him}
              />
            </Reveal>
          )}

          {today && (
            <Reveal delay={165}>
              <View style={{ gap: 12 }}>
                <SectionTitle>Saved for us 💞</SectionTitle>
                <Card pad={8}>
                  {ours && ours.ours.length > 0 ? (
                    ours.ours.map((o, i) => (
                      <TrackRow
                        key={`o-${o.track.id}-${o.addedAt ?? i}`}
                        track={o.track}
                        sub={`${o.track.artist} · saved ${daysAgo(o.addedAt)}`}
                      />
                    ))
                  ) : (
                    <T size={13} soft style={styles.empty}>
                      {oursError
                        ? `Couldn't load your saved songs. (${oursError})`
                        : "Tap 💞 Save on any song you find below and it lands here, in your shared playlist."}
                    </T>
                  )}
                </Card>
              </View>
            </Reveal>
          )}

          {today && (
            <Reveal delay={175}>
              <View style={{ gap: 12 }}>
                <SectionTitle>{`Dedicated to ${him} 💌`}</SectionTitle>
                <Card pad={8}>
                  {ours && ours.fromHer.length > 0 ? (
                    ours.fromHer.map((d) => (
                      <TrackRow
                        key={`d-${d.id}`}
                        track={{
                          id: d.track_id,
                          title: d.title,
                          artist: d.artist,
                          image: d.image,
                        }}
                        sub={`${d.note ? `“${d.note}” · ` : ""}${d.artist} · ${daysAgo(d.created_at)}`}
                      />
                    ))
                  ) : (
                    <T size={13} soft style={styles.empty}>
                      {oursError
                        ? `Couldn't load your dedications. (${oursError})`
                        : `Tap 💌 Dedicate on any song you find below to send it to ${him}. He gets an email.`}
                    </T>
                  )}
                </Card>
              </View>
            </Reveal>
          )}

          {today && today.recent.length > 0 && (
            <Reveal delay={180}>
              <View style={{ gap: 12 }}>
                <SectionTitle>{him}&apos;s day in music</SectionTitle>
                <Card pad={8}>
                  {today.recent.slice(0, 12).map((r) => (
                    <TrackRow
                      key={r.track.id}
                      track={r.track}
                      sub={`${new Date(r.lastPlayedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}${r.plays > 1 ? ` · on repeat ×${r.plays}` : ""}`}
                    />
                  ))}
                </Card>
              </View>
            </Reveal>
          )}

          <View onLayout={(e) => (searchY.current = e.nativeEvent.layout.y)}>
            <Reveal delay={240}>
              <Search
                him={him}
                onAct={act}
                onDedicate={setDedicating}
                onFocus={showSearch}
              />
            </Reveal>
          </View>
        </Screen>
      </KeyboardAvoidingView>

      {!!toast && (
        <View pointerEvents="none" style={styles.toast}>
          <T size={13} weight={600} color="#fff" center>
            {toast}
          </T>
        </View>
      )}

      <DedicateSheet
        track={dedicating}
        him={him}
        onClose={() => setDedicating(null)}
        onSent={(t) => {
          setDedicating(null);
          buzz([20, 50, 20]);
          say(`“${t.title}” is on its way to ${him} 💌`);
          void music
            .ours()
            .then(setOurs)
            .catch(() => {});
        }}
      />
    </>
  );
}

function Header({ him }: { him: string }) {
  return (
    <View style={{ paddingTop: 8 }}>
      <T size={14} weight={600} soft>
        Music with {him}
      </T>
      <T v="display" size={28} style={{ lineHeight: 35 }}>
        Us 🎧
      </T>
    </View>
  );
}

/* ---------- His whole "For her" playlist ---------- */

function ForHerPlaylist({
  songs,
  playlist,
  him,
}: {
  songs: { track: Track; addedAt: string | null }[];
  playlist: { name: string; url: string | null; total: number } | null;
  him: string;
}) {
  const theme = useTheme();
  const name = playlist?.name ?? `From ${him}`;
  return (
    <View style={{ gap: 12 }}>
      <SectionTitle
        action={
          playlist?.url ? (
            <Press
              onPress={() => playOnSpotify({ url: playlist.url ?? undefined })}
              accessibilityRole="button"
              accessibilityLabel={`Open ${name} in Spotify`}
              style={[styles.chip, { backgroundColor: theme.accentSoft }]}
            >
              <T size={12} weight={700} color={theme.accentInk}>
                ▶ Play all
              </T>
            </Press>
          ) : undefined
        }
      >
        {name}
      </SectionTitle>
      <T size={13} soft style={{ marginTop: -6 }}>
        {`Every song ${him} has dedicated to you · ${songs.length} song${songs.length === 1 ? "" : "s"}`}
      </T>
      <Card pad={8}>
        {songs.map((d, i) => (
          <TrackRow
            key={`f-${d.track.id}-${d.addedAt ?? i}`}
            track={d.track}
            sub={`${i === 0 && daysAgo(d.addedAt) === "today" ? "Today's song · " : ""}${d.track.artist} · ${daysAgo(d.addedAt)}`}
          />
        ))}
      </Card>
    </View>
  );
}

/* ---------- Song of the day (his newest dedication) ---------- */

function SongOfTheDay({
  song,
  him,
  problem,
}: {
  song?: { track: Track; addedAt: string | null };
  him: string;
  problem?: string;
}) {
  if (!song) {
    return (
      <Card>
        <Eyebrow>Song of the day</Eyebrow>
        <T size={14} soft style={{ marginTop: 8, lineHeight: 20 }}>
          {problem
            ? `Couldn't load ${him}'s songs for you right now. (${problem})`
            : `No song yet. When ${him} dedicates one to you on Spotify, it shows up right here.`}
        </T>
      </Card>
    );
  }
  const { track, addedAt } = song;
  return (
    <View style={styles.sotdShadow}>
      <LinearGradient
        colors={["#2a1d4e", "#5b2a6e", C.berry]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.sotd}
      >
        <T
          size={11}
          weight={700}
          color="rgba(255,255,255,0.75)"
          style={styles.eyebrowLight}
        >
          {`Song of the day · from ${him}`}
        </T>
        <View
          style={{
            flexDirection: "row",
            gap: 16,
            marginTop: 14,
            alignItems: "center",
          }}
        >
          <Art uri={track.image} size={96} radius={16} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T
              v="display"
              size={21}
              color="#fff"
              style={{ lineHeight: 26 }}
              numberOfLines={2}
            >
              {track.title}
            </T>
            <T
              size={13}
              color="rgba(255,255,255,0.8)"
              style={{ marginTop: 2 }}
              numberOfLines={1}
            >
              {track.artist}
            </T>
            <T size={12} color="rgba(255,255,255,0.6)" style={{ marginTop: 4 }}>
              Dedicated {daysAgo(addedAt)} 💗
            </T>
          </View>
        </View>
        <Press
          onPress={() => playOnSpotify(track)}
          scaleTo={0.96}
          accessibilityRole="button"
          accessibilityLabel={`Play ${track.title} on Spotify`}
          style={styles.playBig}
        >
          <T size={14} weight={700} color="#06240f">
            ▶ Play on Spotify
          </T>
        </Press>
      </LinearGradient>
    </View>
  );
}

/* ---------- Us Space: what he's playing right now, kept live ---------- */

function UsSpace({
  initial,
  him,
}: {
  initial: NowPlaying | null;
  him: string;
}) {
  const theme = useTheme();
  // What he's playing, plus a progress that ticks forward locally between polls.
  const [live, setLive] = useState(() => ({
    now: initial,
    progress: initial?.progressMs ?? 0,
  }));
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) {
    setSeen(initial);
    setLive({ now: initial, progress: initial?.progressMs ?? 0 });
  }

  // Poll while the tab is on screen; tick every second so the progress bar moves.
  useFocusEffect(
    useCallback(() => {
      const poll = setInterval(() => {
        music
          .now()
          .then((r) =>
            setLive({ now: r.now, progress: r.now?.progressMs ?? 0 }),
          )
          .catch(() => {});
      }, NOW_POLL_MS);
      const clock = setInterval(() => {
        setLive((l) =>
          l.now?.isPlaying
            ? {
                ...l,
                progress: Math.min(l.now.track.durationMs, l.progress + 1000),
              }
            : l,
        );
      }, 1000);
      return () => {
        clearInterval(poll);
        clearInterval(clock);
      };
    }, []),
  );

  const { now, progress } = live;
  const playing = now?.isPlaying ?? false;

  return (
    <Card>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Eyebrow>Us Space</Eyebrow>
        {playing && (
          <View style={[styles.live, { backgroundColor: C.mintSoft }]}>
            <View style={[styles.dot, { backgroundColor: C.mint }]} />
            <T size={11} weight={700} color={C.mint}>
              LIVE
            </T>
          </View>
        )}
      </View>
      {now ? (
        <>
          <View
            style={{
              flexDirection: "row",
              gap: 14,
              marginTop: 12,
              alignItems: "center",
            }}
          >
            <Art uri={now.track.image} size={64} radius={12} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={12} soft>
                {playing ? `${him} is listening to` : `${him} paused`}
              </T>
              <T weight={700} size={16} numberOfLines={1}>
                {now.track.title}
              </T>
              <T size={13} soft numberOfLines={1}>
                {now.track.artist}
              </T>
            </View>
          </View>
          <View style={[styles.track, { backgroundColor: theme.accentSoft }]}>
            <View
              style={[
                styles.fill,
                {
                  backgroundColor: theme.accent,
                  width: `${(progress / Math.max(1, now.track.durationMs)) * 100}%`,
                },
              ]}
            />
          </View>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              marginTop: 4,
            }}
          >
            <T size={11} soft>
              {fmtDuration(progress)}
            </T>
            <T size={11} soft>
              {fmtDuration(now.track.durationMs)}
            </T>
          </View>
          <Btn
            small
            onPress={() => playOnSpotify(now.track)}
            style={{
              marginTop: 12,
              alignSelf: "flex-start",
              backgroundColor: SPOTIFY_GREEN,
            }}
            textStyle={{ color: "#06240f" }}
          >
            🎧 Listen along
          </Btn>
          <T size={11} soft style={{ marginTop: 8, lineHeight: 16 }}>
            Opens the same song in your Spotify. Search below to play one next
            on his.
          </T>
        </>
      ) : (
        <T size={14} soft style={{ marginTop: 8, lineHeight: 20 }}>
          {him} isn&apos;t playing anything right now. When he is, you&apos;ll
          see it here live.
        </T>
      )}
    </Card>
  );
}

/* ---------- Search ---------- */

function Search({
  him,
  onAct,
  onDedicate,
  onFocus,
}: {
  him: string;
  onAct: (what: "save" | "queue", t: Track) => void;
  onDedicate: (t: Track) => void;
  /** Typing or new results: bring the search box to the top of the screen. */
  onFocus: () => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Track[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const run = async () => {
    if (!q.trim() || busy) return;
    setBusy(true);
    setErr("");
    try {
      setResults((await music.search(q.trim())).tracks);
      onFocus();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>Find a song</SectionTitle>
      <Field
        value={q}
        onChangeText={setQ}
        onSubmitEditing={run}
        onFocus={onFocus}
        returnKeyType="search"
        placeholder="Song or artist"
        accessibilityLabel="Search Spotify"
      />
      {busy && <ActivityIndicator color={C.berry} />}
      {!!err && (
        <T size={13} color={C.berry}>
          {err}
        </T>
      )}
      {results && results.length === 0 && !busy && (
        <T size={13} soft>
          Nothing found. Try the song and the artist.
        </T>
      )}
      {results && results.length > 0 && (
        <Card pad={8}>
          {results.map((t) => (
            <View key={t.id} style={styles.result}>
              <TrackRow
                track={t}
                sub={`${t.artist} · ${fmtDuration(t.durationMs)}`}
              />
              <View style={styles.actions}>
                <Chipish label="▶ Play" onPress={() => playOnSpotify(t)} />
                <Chipish label="💞 Save" onPress={() => onAct("save", t)} />
                <Chipish label="💌 Dedicate" onPress={() => onDedicate(t)} />
                <Chipish
                  label={`🎧 Play for ${him}`}
                  onPress={() => onAct("queue", t)}
                />
              </View>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

function Chipish({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Press
      onPress={onPress}
      scaleTo={0.95}
      accessibilityRole="button"
      style={[styles.chip, { backgroundColor: theme.accentSoft }]}
    >
      <T size={12} weight={700} color={theme.accentInk}>
        {label}
      </T>
    </Press>
  );
}

/* ---------- Dedicate (with an optional note) ---------- */

function DedicateSheet({
  track,
  him,
  onClose,
  onSent,
}: {
  track: Track | null;
  him: string;
  onClose: () => void;
  onSent: (t: Track) => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [shown, setShown] = useState<Track | null>(track);
  if (track && track !== shown) {
    setShown(track);
    setNote("");
    setErr("");
  }

  const send = async () => {
    if (!shown || busy) return;
    setBusy(true);
    setErr("");
    try {
      await music.dedicate(shown.id, note.trim() || undefined);
      onSent(shown);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={!!track}
      onClose={onClose}
      eyebrow="Dedicate a song"
      title={`For ${him} 💌`}
    >
      {shown && (
        <View style={{ gap: 14 }}>
          <TrackRow track={shown} sub={shown.artist} />
          <Field
            value={note}
            onChangeText={setNote}
            placeholder={`A note for ${him} (optional)`}
            maxLength={300}
            multiline
            style={{ minHeight: 80, textAlignVertical: "top" }}
          />
          {!!err && (
            <T size={13} color={C.berry}>
              {err}
            </T>
          )}
          <Btn onPress={send} disabled={busy}>
            {busy ? "Sending…" : `Send to ${him} 💌`}
          </Btn>
          <T size={12} soft center>
            It goes into his “From you” playlist and he gets an email.
          </T>
        </View>
      )}
    </Sheet>
  );
}

/* ---------- Bits ---------- */

function TrackRow({
  track,
  sub,
}: {
  track: Pick<Track, "id" | "title" | "artist" | "image">;
  sub: string;
}) {
  return (
    <Press
      onPress={() => playOnSpotify({ id: track.id })}
      accessibilityRole="button"
      accessibilityLabel={`Play ${track.title} by ${track.artist} on Spotify`}
      style={styles.row}
    >
      <Art uri={track.image} size={44} radius={8} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight={600} numberOfLines={1}>
          {track.title}
        </T>
        <T size={12} soft numberOfLines={1}>
          {sub}
        </T>
      </View>
    </Press>
  );
}

function Art({
  uri,
  size,
  radius,
}: {
  uri: string | null;
  size: number;
  radius: number;
}) {
  if (!uri) {
    return (
      <View
        style={[
          styles.artEmpty,
          { width: size, height: size, borderRadius: radius },
        ]}
      >
        <T size={size * 0.4}>🎵</T>
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={{ width: size, height: size, borderRadius: radius }}
      accessibilityIgnoresInvertColors
    />
  );
}

const styles = StyleSheet.create({
  sotdShadow: {
    borderRadius: 28,
    shadowColor: "#5b2a6e",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  sotd: { borderRadius: 28, padding: 20, overflow: "hidden" },
  eyebrowLight: { letterSpacing: 1.6, textTransform: "uppercase" },
  playBig: {
    marginTop: 16,
    backgroundColor: SPOTIFY_GREEN,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  live: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  track: { height: 6, borderRadius: 3, marginTop: 14, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 8 },
  result: { paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingHorizontal: 8,
  },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  empty: { padding: 10, lineHeight: 19 },
  artEmpty: {
    backgroundColor: C.bg2,
    alignItems: "center",
    justifyContent: "center",
  },
  toast: {
    position: "absolute",
    left: 24,
    right: 24,
    bottom: 120,
    backgroundColor: "rgba(46,26,43,0.92)",
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
});
