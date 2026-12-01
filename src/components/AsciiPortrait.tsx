import { JetBrainsMono_700Bold } from "@expo-google-fonts/jetbrains-mono/700Bold";
import { useFonts } from "expo-font";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, PixelRatio, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { reducedMotion } from "@/lib/fx";
import { PORTRAIT_SETTINGS } from "@/lib/surprise/settings";
import {
  CHAR_ASPECT,
  REVEAL_SECONDS,
  buildPortrait,
  createAnimator,
  type PhotoGrid,
  type Pointer,
} from "@/lib/surprise/portrait";

const FPS = 15;
/**
 * A bundled monospace font. Phones' own "monospace" can't be trusted: on some (e.g. ColorOS)
 * spaces come out narrower than letters, which shifts every colour layer differently and
 * shreds the picture. JetBrains Mono is exactly 0.6em per character, spaces included.
 */
const MONO = "JetBrainsMono_700Bold";
const FALLBACK_MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const BG_RAMP = " .,:;~-";

/**
 * Her photo as a living ASCII portrait: it scrambles into place while the camera pulls
 * back, then breathes, blinks, sways its hair, and looks at her finger. Plain text
 * layers (no canvas or WebView), so it ships over the air.
 */
export function AsciiPortrait({
  photo,
  insetTop = 0,
  insetBottom = 0,
}: {
  photo: PhotoGrid;
  /** Space to keep clear above / below the portrait (e.g. for a note), in points. */
  insetTop?: number;
  insetBottom?: number;
}) {
  const { width: W, height: H } = useWindowDimensions();
  const [fontLoaded, fontError] = useFonts({ JetBrainsMono_700Bold });
  const fontReady = fontLoaded || !!fontError;
  const font = fontLoaded ? MONO : FALLBACK_MONO;
  const portrait = useMemo(() => buildPortrait(photo, PORTRAIT_SETTINGS), [photo]);
  const anim = useMemo(() => createAnimator(portrait), [portrait]);
  const { cols, rows } = portrait;

  // Fit the width (or 96% of the free height), characters 0.6 as wide as they are tall.
  // The font size is snapped to whole device pixels: Android rounds it up otherwise, which
  // would make the text a little wider than the grid we lay out and touch against.
  const freeH = Math.max(rows, H - insetTop - insetBottom);
  const fit = Math.min((W * 0.96) / cols, ((freeH * 0.96) / rows) * CHAR_ASPECT) / CHAR_ASPECT;
  const ratio = PixelRatio.get();
  const cellH = Math.max(1, Math.floor(fit * ratio)) / ratio;
  const cellW = cellH * CHAR_ASPECT;
  const pw = cols * cellW;
  const ph = rows * cellH;
  const left = (W - pw) / 2;
  const top = insetTop + (freeH - ph) / 2;

  const pointer = useRef<Pointer>({ c: 0, r: 0, down: false });
  const start = useRef(0);
  const [layers, setLayers] = useState<string[]>(() => portrait.layerColours.map(() => ""));

  // The frame loop (starts once the font is in, so the reveal is seen from the beginning).
  useEffect(() => {
    if (!fontReady) return;
    start.current = Date.now();
    const motion = reducedMotion() ? 0.2 : 1;
    const tick = () => {
      const t = (Date.now() - start.current) / 1000 + (reducedMotion() ? REVEAL_SECONDS + 2 : 0);
      setLayers(
        anim.frame({ t, motion, pointer: pointer.current, cellW, cellH, pointerRadius: Math.max(100, H * 0.16) }),
      );
    };
    tick();
    const id = setInterval(tick, 1000 / FPS);
    return () => clearInterval(id);
  }, [anim, cellW, cellH, H, fontReady]);

  // Camera: starts close on her face and pulls back during the reveal, then drifts and breathes.
  const [zoom] = useState(() => new Animated.Value(reducedMotion() ? 1 : 1.9));
  const [breath] = useState(() => new Animated.Value(0));
  const [driftX] = useState(() => new Animated.Value(0));
  const [driftY] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reducedMotion() || !fontReady) return;
    const swing = (v: Animated.Value, ms: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(v, { toValue: -1, duration: ms * 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      );
    const all = Animated.parallel([
      Animated.timing(zoom, {
        toValue: 1,
        duration: (REVEAL_SECONDS + 1.6) * 1000,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      swing(breath, 1250), // ~12 breaths a minute
      swing(driftX, 3700),
      swing(driftY, 4600),
    ]);
    all.start();
    return () => all.stop();
  }, [zoom, breath, driftX, driftY, fontReady]);

  // Scale around her face rather than the middle of the portrait.
  const ax = portrait.focus.c * cellW - pw / 2;
  const ay = portrait.focus.r * cellH - ph / 2;
  const camera = { transform: [{ translateX: ax }, { translateY: ay }, { scale: zoom }, { translateX: -ax }, { translateY: -ay }] };
  const sway = {
    transform: [
      { translateX: driftX.interpolate({ inputRange: [-1, 1], outputRange: [-8, 8] }) },
      { translateY: driftY.interpolate({ inputRange: [-1, 1], outputRange: [-5, 5] }) },
    ],
  };
  const chest = { transform: [{ translateY: breath.interpolate({ inputRange: [-1, 1], outputRange: [1.5, -1.5] }) }] };

  const backdrop = useMemo(() => {
    const bh = cellH * 2;
    const bw = bh * CHAR_ASPECT;
    const bc = Math.ceil(W / bw) + 1;
    const br = Math.ceil(H / bh) + 1;
    let s = "";
    for (let r = 0; r < br; r++) {
      for (let c = 0; c < bc; c++) {
        const h = Math.abs(Math.sin(c * 12.9898 + r * 78.233) * 43758.5453) % 1;
        s += h > 0.55 ? BG_RAMP[1 + Math.floor(((h - 0.55) / 0.45) * (BG_RAMP.length - 1))] : " ";
      }
      s += "\n";
    }
    return { text: s, size: bh, width: bc * bw * 1.2 };
  }, [W, H, cellH]);

  const touch = (x: number, y: number, down: boolean) => {
    pointer.current = { c: (x - left) / cellW, r: (y - top) / cellH, down };
  };

  return (
    <View
      style={styles.root}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => {
        const { pageX, pageY } = e.nativeEvent;
        touch(pageX, pageY, true);
        anim.ripple((pageX - left) / cellW, (pageY - top) / cellH, (Date.now() - start.current) / 1000);
      }}
      onResponderMove={(e) => touch(e.nativeEvent.pageX, e.nativeEvent.pageY, true)}
      onResponderRelease={() => (pointer.current = { ...pointer.current, down: false })}
      onResponderTerminate={() => (pointer.current = { ...pointer.current, down: false })}
      accessible
      accessibilityLabel="An animated portrait of you, drawn with characters"
    >
      <Text
        allowFontScaling={false}
        style={[
          styles.text,
          styles.backdrop,
          { fontFamily: font, fontSize: backdrop.size, lineHeight: backdrop.size, width: backdrop.width },
        ]}
      >
        {backdrop.text}
      </Text>
      <Animated.View pointerEvents="none" style={[styles.stage, { left, top, width: pw, height: ph }, sway]}>
        <Animated.View style={[StyleSheet.absoluteFill, camera]}>
          <Animated.View style={[StyleSheet.absoluteFill, chest]}>
            {layers.map((text, i) => (
              <Layer key={i} text={text} colour={portrait.layerColours[i]} font={font} size={cellH} width={pw * 1.3} />
            ))}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** One colour of the portrait. Only re-renders when its characters change. */
const Layer = memo(function Layer({
  text,
  colour,
  font,
  size,
  width,
}: {
  text: string;
  colour: string;
  font: string;
  size: number;
  width: number;
}) {
  return (
    <Text
      allowFontScaling={false}
      style={[styles.text, { color: colour, fontFamily: font, fontSize: size, lineHeight: size, width }]}
    >
      {text}
    </Text>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#050506", overflow: "hidden" },
  stage: { position: "absolute" },
  text: {
    position: "absolute",
    left: 0,
    top: 0,
    includeFontPadding: false,
    textAlignVertical: "top",
    letterSpacing: 0,
    // No code ligatures ("!=" → "≠" etc.): every character keeps its own cell.
    fontVariant: ["no-contextual", "no-common-ligatures"],
  },
  backdrop: { color: "rgba(255,255,255,0.07)" },
});
