import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { daysAgo, music, playOnSpotify, type Track } from "@/lib/music";
import { C } from "@/lib/theme";
import { Press, T } from "./ui";

/**
 * On Today: the song he dedicated to her today (newest song in his "For her" playlist,
 * if he added it today). Tap to open the Us tab; the button plays it. Hidden otherwise,
 * including when Spotify isn't connected.
 */
export function SongOfDayCard({ him }: { him: string }) {
  const [song, setSong] = useState<Track | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      music
        .today()
        .then((t) => {
          const d = t.forHer[0];
          if (alive) setSong(d && daysAgo(d.addedAt) === "today" ? d.track : null);
        })
        .catch(() => alive && setSong(null));
      return () => {
        alive = false;
      };
    }, []),
  );

  if (!song) return null;
  return (
    <Press onPress={() => router.navigate("/us")} scaleTo={0.97} accessibilityRole="button" accessibilityLabel={`Today's song from ${him}: ${song.title}`}>
      <LinearGradient colors={["#2a1d4e", "#5b2a6e"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
        {song.image ? (
          <Image source={{ uri: song.image }} style={styles.art} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.art, styles.artEmpty]}>
            <T size={22}>🎵</T>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={11} weight={700} color="rgba(255,255,255,0.7)" style={styles.eyebrow}>
            {`Today's song from ${him}`}
          </T>
          <T weight={700} color="#fff" numberOfLines={1} style={{ marginTop: 2 }}>
            {song.title}
          </T>
          <T size={12} color="rgba(255,255,255,0.75)" numberOfLines={1}>
            {song.artist}
          </T>
        </View>
        <Press
          onPress={() => playOnSpotify(song)}
          scaleTo={0.92}
          accessibilityRole="button"
          accessibilityLabel={`Play ${song.title} on Spotify`}
          style={styles.play}
        >
          <T size={16} color="#06240f">
            ▶
          </T>
        </Press>
      </LinearGradient>
    </Press>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 },
  art: { width: 56, height: 56, borderRadius: 12 },
  artEmpty: { backgroundColor: C.bg2, alignItems: "center", justifyContent: "center" },
  eyebrow: { letterSpacing: 1.4, textTransform: "uppercase" },
  play: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#1DB954", alignItems: "center", justifyContent: "center" },
});
