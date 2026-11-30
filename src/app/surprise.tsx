import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AsciiPortrait } from "@/components/AsciiPortrait";
import { Press, T } from "@/components/ui";
import { buzz, reducedMotion } from "@/lib/fx";
import { useAppState } from "@/lib/store";
import { PORTRAIT_PHOTO, markSurpriseOpened } from "@/lib/surprise";

/** Her photo, redrawn as a living ASCII portrait (the surprise behind the gift box). */
export default function SurpriseScreen() {
  const insets = useSafeAreaInsets();
  const { settings } = useAppState();

  // Seeing it once moves it from the gift on Today into Comfort Corner.
  useEffect(() => {
    if (PORTRAIT_PHOTO) markSurpriseOpened();
  }, []);

  // The note fades in once the portrait has revealed itself; the hint fades out.
  const note = useState(() => new Animated.Value(0))[0];
  const hint = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const fade = (v: Animated.Value, to: number, delay: number, duration = 1200) =>
      Animated.timing(v, { toValue: to, delay, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    const show = reducedMotion()
      ? Animated.parallel([fade(note, 1, 0, 1), fade(hint, 0, 0, 1)])
      : Animated.parallel([fade(note, 1, 4800), Animated.sequence([fade(hint, 1, 6000, 800), fade(hint, 0, 4500, 800)])]);
    show.start();
    return () => show.stop();
  }, [note, hint]);

  const close = () => {
    buzz(6);
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      {PORTRAIT_PHOTO ? (
        <AsciiPortrait photo={PORTRAIT_PHOTO} />
      ) : (
        <View style={styles.empty}>
          <T size={14} center color="rgba(255,255,255,0.6)">
            The portrait isn&apos;t in this build yet.
          </T>
        </View>
      )}

      <View pointerEvents="none" style={[styles.bottom, { paddingBottom: insets.bottom + 28 }]}>
        <Animated.View style={{ opacity: note, alignItems: "center" }}>
          <T v="hand" size={26} center color="rgba(255,255,255,0.92)">
            For you, {settings.herName} 💗
          </T>
          <T size={12} center color="rgba(255,255,255,0.55)" style={{ marginTop: 2 }}>
            made of a few thousand little characters · {settings.partnerName}
          </T>
        </Animated.View>
        <Animated.View style={{ opacity: hint, marginTop: 12 }}>
          <T size={12} center color="rgba(255,255,255,0.6)">
            Touch and drag. She&apos;ll look at you ✨
          </T>
        </Animated.View>
      </View>

      <Press
        onPress={close}
        scaleTo={0.9}
        accessibilityRole="button"
        accessibilityLabel="Close the portrait"
        hitSlop={12}
        style={[styles.close, { top: insets.top + 12 }]}
      >
        <T size={18} weight={700} color="rgba(255,255,255,0.85)">
          ✕
        </T>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#050506" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  bottom: { position: "absolute", left: 16, right: 16, bottom: 0, alignItems: "center" },
  close: {
    position: "absolute",
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
});
