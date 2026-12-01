/**
 * The ASCII portrait, in plain JavaScript (no canvas, no WebView), so it ships with
 * `eas update`. A photo (a small grid of colours, see scripts/embed-portrait.js) becomes
 * characters, and each frame is drawn as a handful of monospace text layers, one per
 * colour.
 *
 * The look (tone ramp, colours, reveal, hair, blinking, ripples) is a port of
 * animated-ASCII-portrait's animated-ascii.js:
 *
 * MIT License
 *
 * Copyright (c) 2026 Animated ASCII Portrait contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

export type PhotoGrid = { cols: number; rows: number; rgb: string };

type Box = { x: number; y: number; w: number; h: number };
export type PortraitSettings = { eyes: Box[]; face: Box; wind: { x: number; y: number } };

/** Monospace glyph width ÷ height (Android's monospace and iOS Menlo are both ~0.6). */
export const CHAR_ASPECT = 0.6;
export const REVEAL_SECONDS = 3.4;

// Light → dense. A space means "leave this spot black".
const RAMP = "  .:-~=+*?!7%8@0";
const SCRAMBLE = "!<>-_\\/[]{}=+*^?#%@$&01";
/** How many colours the portrait is reduced to (one text layer each). */
const COLOURS = 16;
/** Soft edge, in characters: the portrait melts into the backdrop. */
const FEATHER = 5;

type Cell = {
  c: number;
  r: number;
  ch: number; // char code
  colour: number; // palette index
  lum: number;
  fade: number;
  delay: number;
  seed: number;
  hair: number;
  strand: number;
  sPhase: number;
  sSpeed: number;
  sAmp: number;
  windSide: number;
  eye?: { u: number; v: number; lid: Cell };
};

type Eye = { cells: Cell[]; cx: number; cy: number; rx: number; ry: number };

export type Portrait = {
  cols: number;
  rows: number;
  cells: Cell[];
  grid: (Cell | null)[];
  eyes: Eye[];
  /** Colour of each text layer: the palette, then eyelash, soft glow, bright glow. */
  layerColours: string[];
  /** Where the camera starts (a point on the face), in cells. */
  focus: { c: number; r: number };
  /** Middle of the eyes, in cells. */
  eyeMid: { c: number; r: number };
  wind: { x: number; y: number };
};

const LASH = COLOURS;
const GLOW_SOFT = COLOURS + 1;
const GLOW = COLOURS + 2;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (a: number, b: number, c = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function decodeBase64(s: string): Uint8Array {
  const lookup = new Uint8Array(128);
  for (let i = 0; i < B64.length; i++) lookup[B64.charCodeAt(i)] = i;
  const clean = s.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (lookup[clean.charCodeAt(i)] << 18) |
      (lookup[clean.charCodeAt(i + 1)] << 12) |
      ((lookup[clean.charCodeAt(i + 2)] ?? 0) << 6) |
      (lookup[clean.charCodeAt(i + 3)] ?? 0);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/* ============================================================
   Photo → characters (once)
   ============================================================ */

export function buildPortrait(photo: PhotoGrid, settings: PortraitSettings): Portrait {
  const { cols, rows } = photo;
  const px = decodeBase64(photo.rgb);
  const lumAt = (c: number, r: number) => {
    const j = (clamp(r, 0, rows - 1) * cols + clamp(c, 0, cols - 1)) * 3;
    return (0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]) / 255;
  };
  const localMean = (c: number, r: number) => {
    let sum = 0;
    for (let y = r - 2; y <= r + 2; y++) for (let x = c - 4; x <= c + 4; x++) sum += lumAt(x, y);
    return sum / 45;
  };

  // Background = near-white pixels connected to the photo's border (flood fill).
  const isBackdrop = (c: number, r: number) => {
    const j = (r * cols + c) * 3;
    const sat = Math.max(px[j], px[j + 1], px[j + 2]) - Math.min(px[j], px[j + 1], px[j + 2]);
    return lumAt(c, r) > 0.8 && sat < 30;
  };
  const bgMask = new Uint8Array(cols * rows);
  const stack: number[] = [];
  for (let c = 0; c < cols; c++) stack.push(c, 0, c, rows - 1);
  for (let r = 0; r < rows; r++) stack.push(0, r, cols - 1, r);
  while (stack.length) {
    const r = stack.pop()!;
    const c = stack.pop()!;
    if (c < 0 || r < 0 || c >= cols || r >= rows || bgMask[r * cols + c] || !isBackdrop(c, r)) continue;
    bgMask[r * cols + c] = 1;
    stack.push(c + 1, r, c - 1, r, c, r + 1, c, r - 1);
  }
  // Off the top and sides counts as background; off the bottom doesn't (she runs off the edge).
  const bgAt = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? r < rows : bgMask[r * cols + c] === 1);

  const face = settings.face;
  const fcx = face.x * cols;
  const fcy = face.y * rows;
  const cells: Cell[] = [];
  const grid: (Cell | null)[] = new Array(cols * rows).fill(null);
  const rgb: number[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Skip the background, and trim one cell off its edge to remove halos.
      if (bgAt(c, r) || bgAt(c - 1, r) || bgAt(c + 1, r) || bgAt(c, r - 1) || bgAt(c, r + 1)) continue;
      const i = (r * cols + c) * 3;
      // Brightness, with local contrast boosted so hair strands and features pop.
      const base = lumAt(c, r);
      const lum = clamp(base + (base - localMean(c, r)) * 1.6, 0, 1);
      // Face oval distance (1 = on the edge). Hair = darker cells outside the face.
      const fd = Math.hypot((c - fcx) / (face.w * cols), (r - fcy) / (face.h * rows));
      const hair = fd > 1 && lum < 0.33 ? clamp((fd - 1) * 1.4, 0, 1) * smooth(fcy - face.h * rows, rows * 0.7, r) : 0;
      const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
      const cell: Cell = {
        c,
        r,
        ch: 32,
        colour: 0,
        lum,
        fade: 1,
        // Reveal from the face outwards, with a little randomness.
        delay: 0.4 + clamp(fd / 3.2, 0, 1) * (REVEAL_SECONDS - 1.2) + hash(c, r) * 0.6,
        seed: hash(r, c, 7),
        hair,
        strand,
        sPhase: hash(strand, 1) * 6.283,
        sSpeed: 0.6 + hash(strand, 2) * 0.8,
        sAmp: 0,
        windSide: smooth(face.x - 0.05, face.x + 0.3, c / cols), // 0 = sheltered side
      };
      rgb.push(px[i], px[i + 1], px[i + 2]);
      cells.push(cell);
      grid[r * cols + c] = cell;
    }
  }

  // Stretch the tones so the darkest 3% and brightest 3% use the full ramp.
  const sorted = cells.map((k) => k.lum).sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.03)] ?? 0;
  const hi = sorted[Math.floor(sorted.length * 0.97)] ?? 1;
  for (const k of cells) k.lum = clamp((k.lum - lo) / (hi - lo || 1), 0, 1);

  // Feather: how many cells each character is from the background (or the photo's edge).
  const dist = new Float32Array(cols * rows).fill(FEATHER);
  const queue: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (bgMask[i]) {
        dist[i] = 0;
        queue.push(i);
      } else {
        const edge = Math.min(c + 1, cols - c, r + 1, rows - r);
        if (edge < FEATHER) {
          dist[i] = edge;
          queue.push(i);
        }
      }
    }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const c = i % cols;
    const r = (i / cols) | 0;
    const d = dist[i] + 1;
    if (d >= FEATHER) continue;
    for (const j of [c > 0 ? i - 1 : -1, c < cols - 1 ? i + 1 : -1, r > 0 ? i - cols : -1, r < rows - 1 ? i + cols : -1]) {
      if (j >= 0 && dist[j] > d) {
        dist[j] = d;
        queue.push(j);
      }
    }
  }

  // Character + colour. Colour = the photo's own colour, a little more saturated, at the
  // brightness of the tone, faded toward black at the edges.
  const colours: number[][] = [];
  cells.forEach((k, n) => {
    k.fade = smooth(0, FEATHER, dist[k.r * cols + k.c]);
    if (k.hair) {
      const loose = k.fade < 0.9;
      const active = hash(k.strand, 4) > 0.75 || (loose && hash(k.strand, 5) > 0.4);
      k.sAmp = active ? (0.6 + hash(k.strand, 3) * 0.9) * (0.3 + 0.7 * k.windSide) : 0.08;
    }
    const nTone = clamp((k.lum - 0.04) / 0.92, 0, 1);
    const ink = (0.2 + 0.8 * Math.pow(nTone, 0.85)) * (0.45 + 0.55 * k.fade);
    k.ch = RAMP.charCodeAt(clamp(Math.round(ink * (RAMP.length - 1)), 0, RAMP.length - 1));
    const [R, G, B] = [rgb[n * 3], rgb[n * 3 + 1], rgb[n * 3 + 2]];
    const grey = (R + G + B) / 3;
    let r = grey + (R - grey) * 1.35;
    let g = grey + (G - grey) * 1.35;
    let b = grey + (B - grey) * 1.35;
    const m = Math.max(r, g, b, 1);
    const value = (120 + ink * 135) * k.fade;
    r = clamp((r / m) * value, 0, 255);
    g = clamp((g / m) * value, 0, 255);
    b = clamp((b / m) * value, 0, 255);
    colours.push([r, g, b]);
  });

  // Reduce to a few colours (k-means), one text layer each.
  const palette = kMeans(colours, COLOURS);
  cells.forEach((k, n) => (k.colour = nearest(palette, colours[n])));

  // Eyes: the cells inside each eye, so they can blink and look around.
  const eyes: Eye[] = settings.eyes.map((e) => {
    const cx = e.x * cols;
    const cy = e.y * rows;
    const rx = (e.w * cols) / 2;
    const ry = Math.max((e.h * rows) / 2, 1.2);
    const list: Cell[] = [];
    const lid = grid[Math.round(cy - ry - 1.5) * cols + Math.round(cx)] ?? null;
    for (let r = Math.floor(cy - ry); r <= Math.ceil(cy + ry); r++)
      for (let c = Math.floor(cx - rx); c <= Math.ceil(cx + rx); c++) {
        const cell = r >= 0 && r < rows && c >= 0 && c < cols ? grid[r * cols + c] : null;
        if (!cell) continue;
        const u = (c - cx) / rx;
        const v = (r - cy) / ry;
        if (u * u + v * v <= 1) {
          cell.eye = { u, v, lid: cell };
          list.push(cell);
        }
      }
    // Eyelid colour = skin just above the eye.
    for (const cell of list) cell.eye!.lid = lid ?? list[0];
    return { cells: list, cx, cy, rx, ry };
  });

  const toHex = (c: number[]) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  return {
    cols,
    rows,
    cells,
    grid,
    eyes,
    layerColours: [...palette.map(toHex), "#2a2a2a", "rgba(255,255,255,0.55)", "#ffffff"],
    focus: { c: fcx, r: fcy },
    eyeMid: eyes.length
      ? { c: eyes.reduce((s, e) => s + e.cx, 0) / eyes.length, r: eyes[0].cy }
      : { c: fcx, r: fcy },
    wind: settings.wind,
  };
}

function nearest(palette: number[][], p: number[]) {
  let best = 0;
  let bestD = Infinity;
  palette.forEach((q, i) => {
    const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

function kMeans(points: number[][], k: number): number[][] {
  if (!points.length) return [[255, 255, 255]];
  // Start from brightness quantiles so it's deterministic and spans the range.
  const byLum = [...points].sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  let centres = Array.from({ length: Math.min(k, points.length) }, (_, i) => [
    ...byLum[Math.floor(((i + 0.5) / k) * byLum.length)],
  ]);
  for (let iter = 0; iter < 12; iter++) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (const p of points) {
      const s = sums[nearest(centres, p)];
      s[0] += p[0];
      s[1] += p[1];
      s[2] += p[2];
      s[3]++;
    }
    centres = centres.map((c, i) => (sums[i][3] ? [sums[i][0] / sums[i][3], sums[i][1] / sums[i][3], sums[i][2] / sums[i][3]] : c));
  }
  return centres;
}

/* ============================================================
   Characters → frames
   ============================================================ */

export type Pointer = { c: number; r: number; down: boolean };

/** In cells, plus the cell size in px (the touch effects are measured in px, like the original). */
export type FrameInput = { t: number; motion: number; pointer: Pointer; cellW: number; cellH: number; pointerRadius: number };

/** Blink amount: 0 = open, 1 = closed. Blinks every few seconds, sometimes twice. */
function blinkAmount(t: number) {
  const n = Math.floor(t / 4.2);
  const local = t - n * 4.2 - hash(n, 3) * 1.5;
  const one = (x: number) => (x > 0 && x < 0.22 ? Math.sin((x / 0.22) * Math.PI) : 0);
  return Math.max(one(local), hash(n, 9) > 0.7 ? one(local - 0.3) : 0);
}

/**
 * Keeps the moving state (gaze, touch presence, ripples) and draws frames: one string
 * per text layer, every line padded to the full width so the layers line up.
 */
export function createAnimator(p: Portrait) {
  const { cols, rows } = p;
  const lineLen = cols + 1;
  const size = rows * lineLen;
  const layerCount = p.layerColours.length;
  const template = new Uint16Array(size).fill(32);
  for (let r = 0; r < rows; r++) template[r * lineLen + cols] = 10;
  const buffers = Array.from({ length: layerCount }, () => new Uint16Array(size));
  const owner = new Int8Array(size);
  const last: string[] = new Array(layerCount).fill("");
  const gaze = { x: 0, y: 0 };
  let presence = 0;
  const pointer = { c: 0, r: 0 };
  const ripples: { c: number; r: number; t: number }[] = [];

  const put = (c: number, r: number, layer: number, ch: number) => {
    if (c < 0 || r < 0 || c >= cols || r >= rows || ch === 32) return;
    const i = r * lineLen + c;
    const prev = owner[i];
    if (prev >= 0) buffers[prev][i] = 32;
    buffers[layer][i] = ch;
    owner[i] = layer;
  };

  function frame(input: FrameInput): string[] {
    const { t, motion, cellW, cellH } = input;
    for (const b of buffers) b.set(template);
    owner.fill(-1);

    // Touch: glide toward the finger, fade in/out.
    if (input.pointer.down) {
      pointer.c += (input.pointer.c - pointer.c) * 0.5;
      pointer.r += (input.pointer.r - pointer.r) * 0.5;
    }
    presence += ((input.pointer.down ? 1 : 0) - presence) * 0.25;

    // Eyes follow the finger (or wander when idle).
    const wanderX = Math.sin(t * 0.4) * 0.4;
    const wanderY = Math.sin(t * 0.3) * 0.2;
    const targetX = wanderX + (clamp(((pointer.c - p.eyeMid.c) * cellW) / 300, -1, 1) - wanderX) * presence;
    const targetY = wanderY + (clamp(((pointer.r - p.eyeMid.r) * cellH) / 300, -1, 1) - wanderY) * presence;
    gaze.x += (targetX - gaze.x) * 0.3;
    gaze.y += (targetY - gaze.y) * 0.3;
    const blink = blinkAmount(t);

    for (let i = ripples.length - 1; i >= 0; i--) if (t - ripples[i].t > 2.5) ripples.splice(i, 1);
    const R = input.pointerRadius;
    const tick = Math.floor(t * 4);

    for (const cell of p.cells) {
      // Reveal: characters scramble, then settle into place.
      const prog = (t - cell.delay) / 0.7;
      if (prog <= 0) continue;
      let ch = cell.ch;
      let layer = cell.colour;
      let c = cell.c;
      let r = cell.r;
      let glow = 0;
      if (prog < 1) ch = SCRAMBLE.charCodeAt(Math.floor(t * 30 + cell.seed * 100) % SCRAMBLE.length);

      // Hair: gusts push the strands that catch the wind, then they settle back.
      if (cell.hair) {
        const w = cell.hair * motion * cell.sAmp;
        const gust = Math.pow(0.5 + 0.5 * Math.sin(t * cell.sSpeed + cell.sPhase - cell.r * 0.09), 2);
        const flutter = Math.sin(t * cell.sSpeed * 3.1 + cell.r * 0.35 + cell.sPhase * 2) * 0.25;
        c += Math.round((p.wind.x * gust * 2.4 + flutter) * w);
        r += Math.round(p.wind.y * gust * 2.4 * w * 0.6);
      }

      // Eyes: move the pupils toward the gaze, close the lids when blinking.
      if (cell.eye && prog >= 1) {
        const sr = cell.r - Math.round(gaze.y);
        const sc = cell.c - Math.round(gaze.x * 1.5);
        const src = sr >= 0 && sr < rows && sc >= 0 && sc < cols ? p.grid[sr * cols + sc] : null;
        if (src && src.eye && Math.abs(cell.eye.u) < 0.85) {
          ch = src.ch;
          layer = src.colour;
        }
        const lidLine = -1 + 2.2 * blink;
        if (cell.eye.v < lidLine - 0.35) {
          ch = cell.eye.lid.ch;
          layer = cell.eye.lid.colour;
        } else if (cell.eye.v < lidLine + 0.35 && blink > 0.05) {
          ch = 45; // "-"
          layer = LASH;
        }
      }

      // Finger: soft water-like ripples that keep rolling outward from it.
      if (presence > 0.01) {
        const dx = (cell.c - pointer.c) * cellW;
        const dy = (cell.r - pointer.r) * cellH;
        const d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const f = Math.pow(1 - d2 / (R * R), 2) * presence;
          const wave = Math.sin(Math.sqrt(d2) * 0.09 - t * 6);
          glow = Math.max(0, wave) * f * 0.6;
        }
      }

      // Tap ripples: an expanding ring that lights the characters.
      for (const rp of ripples) {
        const age = t - rp.t;
        const rd = Math.hypot((cell.c - rp.c) * cellW, (cell.r - rp.r) * cellH);
        const band = 1 - Math.abs(rd - age * 420) / 50;
        if (band > 0) glow = Math.max(glow, band * band * (1 - age / 2.5));
      }

      // Shimmer: a few random characters twinkle each moment.
      if (prog >= 1 && hash(cell.c, cell.r, tick) > 0.996) glow = Math.max(glow, 0.6);

      if (glow > 0.12 && ch !== 32) layer = glow > 0.4 ? GLOW : GLOW_SOFT;
      else if (glow > 0.12 && cell.lum > 0.1) {
        ch = 46; // "." so ripples cross dark patches too
        layer = GLOW_SOFT;
      }
      put(c, r, layer, ch);
    }

    return buffers.map((b, i) => {
      const s = String.fromCharCode.apply(null, b as unknown as number[]);
      if (s === last[i]) return last[i];
      last[i] = s;
      return s;
    });
  }

  return {
    frame,
    /** A tap at (c, r): start a ripple ring. */
    ripple(c: number, r: number, t: number) {
      ripples.push({ c, r, t });
      pointer.c = c;
      pointer.r = r;
    },
  };
}
