import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AsciiPortrait } from "@/components/AsciiPortrait";
import { Press, T } from "@/components/ui";
import { buzz, reducedMotion } from "@/lib/fx";
import { useAppState } from "@/lib/store";
import { PORTRAIT_PHOTO, markSurpriseOpened } from "@/lib/surprise";
import { PORTRAIT_MESSAGE } from "@/lib/surprise/message";

/** When the note starts typing (the portrait has finished its reveal by then), and how fast. */
const TYPE_START_MS = 5200;
const MS_PER_CHAR = 38;

/** Her photo, redrawn as a living ASCII portrait, with a note from him underneath. */
export default function SurpriseScreen() {
  const insets = useSafeAreaInsets();
  const { height: H } = useWindowDimensions();
  // Height of the note at the bottom, so the portrait fits in the space above it.
  const [panelH, setPanelH] = useState(() => H * 0.36);
  const { settings } = useAppState();

  // Seeing it once moves it from the gift on Today into Comfort Corner.
  useEffect(() => {
    if (PORTRAIT_PHOTO) markSurpriseOpened();
  }, []);

  // The heading fades in once the portrait has revealed itself; the hint fades in and out.
  const note = useState(() => new Animated.Value(0))[0];
  const hint = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const fade = (v: Animated.Value, to: number, delay: number, duration = 1200) =>
      Animated.timing(v, { toValue: to, delay, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    const show = reducedMotion()
      ? Animated.parallel([fade(note, 1, 0, 1), fade(hint, 0, 0, 1)])
      : Animated.parallel([fade(note, 1, 4400), Animated.sequence([fade(hint, 1, 2500, 800), fade(hint, 0, 5000, 800)])]);
    show.start();
    return () => show.stop();
  }, [note, hint]);

  // The note types itself out, letter by letter.
  const { body, closing } = PORTRAIT_MESSAGE;
  const total = body.length + closing.length;
  const [typed, setTyped] = useState(() => (reducedMotion() ? total : 0));
  useEffect(() => {
    if (reducedMotion()) return;
    let id: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      id = setInterval(() => {
        setTyped((n) => {
          if (n + 1 >= total && id) clearInterval(id);
          return Math.min(total, n + 1);
        });
      }, MS_PER_CHAR);
    }, TYPE_START_MS);
    return () => {
      clearTimeout(start);
      if (id) clearInterval(id);
    };
  }, [total]);
  const bodyShown = Math.min(typed, body.length);
  const closingShown = Math.max(0, typed - body.length);

  const close = () => {
    buzz(6);
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      {PORTRAIT_PHOTO ? (
        <AsciiPortrait photo={PORTRAIT_PHOTO} insetTop={insets.top + 44} insetBottom={Math.max(0, panelH - 40)} />
      ) : (
        <View style={styles.empty}>
          <T size={14} center color="rgba(255,255,255,0.6)">
            The portrait isn&apos;t in this build yet.
          </T>
        </View>
      )}

      <Animated.View pointerEvents="none" style={[styles.hint, { top: insets.top + 22, opacity: hint }]}>
        <T size={12} center color="rgba(255,255,255,0.6)">
          Touch and drag. She&apos;ll look at you ✨
        </T>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.bottom, { opacity: note }]}
        onLayout={(e) => setPanelH(e.nativeEvent.layout.height)}
        accessible
        accessibilityLabel={`For you, ${settings.herName}. ${body} ${closing} From ${settings.partnerName}.`}
      >
        <LinearGradient
          colors={["rgba(5,5,6,0)", "rgba(5,5,6,0.82)", "rgba(5,5,6,0.95)"]}
          locations={[0, 0.28, 1]}
          style={[styles.panel, { paddingBottom: insets.bottom + 22 }]}
        >
          <T v="hand" size={28} center color="rgba(255,255,255,0.95)">
            For you, {settings.herName} 💗
          </T>
          {/* The untyped rest is laid out but invisible, so the text doesn't reflow as it types. */}
          <T v="hand" size={20} center color="rgba(255,255,255,0.88)" style={styles.body}>
            {body.slice(0, bodyShown)}
            <Text style={styles.hidden}>{body.slice(bodyShown)}</Text>
          </T>
          <T v="hand" size={25} center color="#ff9fc6" style={styles.closing}>
            {closing.slice(0, closingShown)}
            <Text style={styles.hidden}>{closing.slice(closingShown)}</Text>
          </T>
          <T size={12} center color="rgba(255,255,255,0.55)" style={{ marginTop: 6 }}>
            — {settings.partnerName}
          </T>
        </LinearGradient>
      </Animated.View>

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
  hint: { position: "absolute", left: 64, right: 64 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0 },
  panel: { paddingTop: 48, paddingHorizontal: 24, alignItems: "center" },
  body: { marginTop: 8, lineHeight: 25 },
  closing: { marginTop: 10, lineHeight: 30 },
  hidden: { color: "transparent" },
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
