import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, View, type ViewInstance } from "react-native";
import { burst, buzz, reducedMotion } from "@/lib/fx";
import { C } from "@/lib/theme";
import { GiftBox } from "./illustrations";
import { Press, T } from "./ui";

/** How many wiggles also buzz the phone (after that it only wiggles, so it never nags). */
const BUZZES = 4;

/**
 * A wrapped present on Today that wiggles (and buzzes) until she opens it. Unwrapping
 * pops the lid, throws confetti and opens the ASCII portrait.
 */
export function SurpriseGift({ partnerName }: { partnerName: string }) {
  const ref = useRef<ViewInstance>(null);
  const wiggle = useState(() => new Animated.Value(0))[0];
  const lid = useState(() => new Animated.Value(0))[0];
  const buzzed = useRef(0);
  const [opening, setOpening] = useState(false);

  // Shake every few seconds while Today is on screen.
  useFocusEffect(
    useCallback(() => {
      if (opening) return;
      const shake = () => {
        if (buzzed.current < BUZZES) {
          buzzed.current++;
          buzz([18, 70, 18]);
        }
        if (reducedMotion()) return;
        wiggle.setValue(0);
        Animated.timing(wiggle, { toValue: 1, duration: 650, easing: Easing.linear, useNativeDriver: true }).start();
      };
      const first = setTimeout(shake, 1200);
      const every = setInterval(shake, 3200);
      return () => {
        clearTimeout(first);
        clearInterval(every);
      };
    }, [opening, wiggle]),
  );

  const open = () => {
    if (opening) return;
    setOpening(true);
    buzz([30, 60, 30, 60, 80]);
    Animated.timing(lid, {
      toValue: 1,
      duration: reducedMotion() ? 1 : 550,
      easing: Easing.out(Easing.back(1.6)),
      useNativeDriver: true,
    }).start();
    setTimeout(() => burst(ref, ["💗", "✨", "🎀", "💖", "🌸"], 22), 250);
    setTimeout(() => {
      router.push("/surprise");
      // Reset in case she comes back before it's marked opened.
      setTimeout(() => {
        lid.setValue(0);
        setOpening(false);
      }, 800);
    }, 900);
  };

  const rotate = wiggle.interpolate({
    inputRange: [0, 0.15, 0.3, 0.45, 0.6, 0.75, 1],
    outputRange: ["0deg", "-9deg", "8deg", "-6deg", "5deg", "-2deg", "0deg"],
  });
  const hop = wiggle.interpolate({ inputRange: [0, 0.3, 0.6, 1], outputRange: [0, -6, 0, 0] });
  const lidStyle = {
    transform: [
      { translateY: lid.interpolate({ inputRange: [0, 1], outputRange: [0, -46] }) },
      { translateX: lid.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) },
      { rotate: lid.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "24deg"] }) },
    ],
  };

  return (
    <Press onPress={open} scaleTo={0.97} accessibilityRole="button" accessibilityLabel={`A surprise from ${partnerName}. Tap to unwrap`}>
      <View style={styles.shadow}>
        <LinearGradient colors={["#2a1d4e", "#5b2a6e", C.berry]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
          <View style={{ flex: 1 }}>
            <T size={11} weight={700} color="rgba(255,255,255,0.7)" style={styles.eyebrow}>
              Something&apos;s waiting for you
            </T>
            <T v="display" size={22} color="#fff" style={{ marginTop: 4, lineHeight: 28 }}>
              A little surprise from {partnerName} 🎀
            </T>
            <T size={13} color="rgba(255,255,255,0.8)" style={{ marginTop: 6 }}>
              {opening ? "Unwrapping…" : "Tap the box to unwrap it"}
            </T>
          </View>
          <Animated.View
            ref={ref}
            collapsable={false}
            style={{ transform: [{ translateY: hop }, { rotate }] }}
          >
            <GiftBox size={108} lidStyle={lidStyle} />
          </Animated.View>
        </LinearGradient>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: 28,
    shadowColor: "#5b2a6e",
    shadowOpacity: 0.4,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  card: { borderRadius: 28, padding: 20, flexDirection: "row", alignItems: "center", gap: 12, overflow: "hidden" },
  eyebrow: { letterSpacing: 1.6, textTransform: "uppercase" },
});
