import assert from "node:assert/strict";
import { test } from "node:test";
import { bayerMatrix, ditherLevel, ditherRgbInPlace, glowPixelArt, glowStrength, glowTones, grainThreshold } from "../src/ditherMath.js";
import { ditherGrid } from "../src/backdropRenderer.js";
import { DITHER_STYLES } from "../src/config.js";

test("background dither: pixel-art glow made of a few far-apart tones, never a flat fill", () => {
  const m = bayerMatrix(16);
  assert.equal(new Set(m.flat()).size, 256, "every threshold used once");
  assert.equal(ditherLevel(0, 7, 0.5), 0);
  assert.equal(ditherLevel(1, 7, 0.5), 6);

  const width = 96;
  const height = 48;
  const rgb = [59, 130, 246];
  for (const style of DITHER_STYLES) {
    const px = glowPixelArt({ width, height, cx: 0.5, rgb, intensity: 0.55, style });
    const colors = new Set();
    for (let i = 0; i < px.length; i += 4) if (px[i + 3]) colors.add(`${px[i]},${px[i + 1]},${px[i + 2]}`);
    assert.ok(colors.size >= 3 && colors.size <= 4, `${style}: only its few tones (${colors.size})`);
    // The tones are far apart in lightness: that is what keeps the pattern visible.
    const lum = [...colors].map((c) => c.split(",").map(Number)).map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
    assert.ok(Math.max(...lum) - Math.min(...lum) > 90, `${style}: tones far apart`);
    // Even the core keeps mixing two tones: no flat, smooth-looking area.
    const core = new Set();
    for (let y = 40; y < 48; y += 1) for (let x = 40; x < 56; x += 1) { const i = (y * width + x) * 4; core.add(`${px[i]},${px[i + 1]},${px[i + 2]},${px[i + 3]}`); }
    assert.ok(core.size >= 2, `${style}: the core is dithered, not flat`);
    assert.equal(px[3], 0, `${style}: top-left corner is clear`);
  }
  // Spectrum drifts in hue; bayer and grain keep one hue.
  const hueSpread = (style) => {
    const tones = glowTones(rgb, style).slice(1).map(([c]) => c);
    return Math.max(...tones.map((c) => c[1] - c[2])) - Math.min(...tones.map((c) => c[1] - c[2]));
  };
  assert.ok(hueSpread("spectrum") > hueSpread("bayer"));
  // Grain is not Bayer's grid: its thresholds do not repeat every 16 cells.
  let repeats = 0;
  for (let x = 0; x < 64; x += 1) repeats += grainThreshold(x, 3) === grainThreshold(x + 16, 3) ? 1 : 0;
  assert.ok(repeats < 4);

  const data = new Uint8ClampedArray([100, 150, 200, 255, 100, 150, 200, 255]);
  ditherRgbInPlace(data, 2, 1, 4);
  for (const v of data) assert.ok([0, 85, 170, 255].includes(v), `quantized ${v}`);

  // Cells are whole device pixels; huge panes get coarser cells instead of huge canvases.
  assert.deepEqual(ditherGrid(1500, 900, 1.5), { cell: 2, cols: 750, rows: 450 });
  const big = ditherGrid(3840, 2160, 2);
  assert.ok(big.cols * big.rows <= 1_200_000);
  assert.equal(Number.isInteger(big.cell * 2), true);
});

test("the glow stays near the composer: compact enough not to reach the top half or the far sides", () => {
  assert.equal(glowStrength(0.5, 0.45, 0.5, 1), 0, "nothing above ~55% height");
  assert.equal(glowStrength(0, 0.98, 0.5, 1), 0, "the far left edge is clear at the bottom");
  assert.ok(glowStrength(0.5, 0.97, 0.5, 0.55) > 0.4, "strong behind the composer");
});

test("background dither cells are the same CSS size on every screen", () => {
  assert.equal(ditherGrid(1000, 800, 2).cell, 2, "2x Retina (default Medium): 4 device px per cell");
  assert.equal(ditherGrid(1000, 800, 2, 4 / 3).cell, 1.5, "Fine on Retina: about one bot-avatar pixel");
  assert.equal(ditherGrid(1000, 800, 3, 3).cell, 3);
  for (const dpr of [1, 1.25, 1.5, 2, 3]) {
    const { cell } = ditherGrid(1000, 800, dpr);
    assert.ok(Math.abs(cell * dpr - Math.round(cell * dpr)) < 1e-9, `whole device pixels at ${dpr}x`);
    assert.ok(cell >= 1.5, `visible at ${dpr}x`);
  }
});

test("grain and bayer are different pixel patterns", () => {
  const a = glowPixelArt({ width: 64, height: 32, cx: 0.5, rgb: [59, 130, 246], intensity: 0.6, style: "bayer" });
  const b = glowPixelArt({ width: 64, height: 32, cx: 0.5, rgb: [59, 130, 246], intensity: 0.6, style: "grain" });
  let diff = 0;
  for (let i = 3; i < a.length; i += 4) diff += a[i] !== b[i] ? 1 : 0;
  assert.ok(diff > 50, "grain scatters pixels differently from bayer");
});
