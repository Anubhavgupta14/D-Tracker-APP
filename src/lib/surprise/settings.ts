import type { PortraitSettings } from "./portrait";

/**
 * Where her eyes and face are in the embedded photo, so the portrait can blink and
 * follow her finger. Positions are fractions of the photo: x 0 = left edge → 1 = right,
 * y 0 = top → 1 = bottom.
 *
 * Easiest way to get these for a new photo: in the animated-ASCII-portrait repo run
 * `node tools/embed-photo.js her-photo.jpg`, open index.html, press C and click the left
 * eye, the right eye and the bottom of the chin. Paste the printed `eyes` and `face` here.
 */
export const PORTRAIT_SETTINGS: PortraitSettings = {
  eyes: [
    { x: 0.367, y: 0.387, w: 0.104, h: 0.031 },
    { x: 0.597, y: 0.387, w: 0.104, h: 0.031 },
  ],
  face: { x: 0.482, y: 0.457, w: 0.23, h: 0.231 },
  // Which way the hair blows: x 1 = right, -1 = left; y -0.2 = slightly up.
  wind: { x: 1, y: -0.2 },
};
