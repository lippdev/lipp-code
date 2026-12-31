import assert from "node:assert/strict";
import { test } from "node:test";
import { STORAGE_KEYS, T3PLUS } from "../src/config.js";
import { luminance, mainColor, parseHex, uiColors } from "../src/uiAccent.js";
import { createApp, createDom, createFakeChromeStorage, settle } from "./helpers.js";

const pixels = (...areas) => Uint8ClampedArray.from(areas.flatMap(([count, rgb]) => Array.from({ length: count }, () => [...rgb, 255]).flat()));
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 12);
const against = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

test("a picture's main color is its strongest vivid hue; a grey picture has none", () => {
  const orange = [250, 120, 20];
  assert.ok(near(mainColor(pixels([600, [10, 10, 30]], [250, orange], [100, [20, 90, 200]])), orange));
  assert.ok(near(mainColor(pixels([900, [60, 75, 70]], [100, [240, 40, 160]])), [240, 40, 160]), "a large dull area does not win over a vivid one");
  assert.ok(near(mainColor(pixels([50, [255, 10, 5]], [50, [255, 5, 10]])), [255, 8, 8]), "red on both sides of the hue circle is one color");
  assert.equal(mainColor(pixels([500, [90, 90, 92]], [500, [20, 20, 20]])), null);
  assert.equal(mainColor(pixels([995, [30, 30, 30]], [5, orange])), null, "a few stray pixels are not the picture's color");
  assert.equal(mainColor(new Uint8ClampedArray(0)), null);
});

test("the color stays visible on its page, and the icon on it readable", () => {
  for (const hex of ["#000040", "#3b0764", "#f97316", "#facc15", "#ffffff", "#10b981", "#2563eb", "#ec4899"]) for (const dark of [true, false]) {
    const { color, foreground } = uiColors(parseHex(hex), dark);
    assert.match(color, /^#[0-9a-f]{6}$/);
    assert.ok(against(luminance(parseHex(color)), dark ? 0.003 : 1) >= 3, `${hex} ${dark}`);
    assert.ok(against(luminance(parseHex(color)), luminance(parseHex(foreground))) >= 3, `${hex} icon`);
  }
  assert.equal(uiColors(parseHex("#2563eb"), true).foreground, "#ffffff");
  assert.equal(uiColors(parseHex("#facc15"), true).foreground, "#000000");
  assert.equal(uiColors(parseHex("#f97316"), true).color, "#f97316", "a color that already works is not changed");
});

const start = async (gradient, imageColor) => {
  const dom = createDom("/env1/a1", '<div data-chat-composer-surface="true"></div>');
  dom.window.document.documentElement.classList.add("dark");
  const storage = createFakeChromeStorage();
  await storage.area.set({ [STORAGE_KEYS.settings]: { version: 3, composerGradient: gradient } });
  const { app } = createApp(dom, storage, { backdropRenderer: { update() {}, clear() {}, imageColor } });
  await app.start();
  await settle();
  const root = dom.window.document.documentElement;
  return { app, root, read: () => [root.hasAttribute(T3PLUS.uiAccentAttr), root.style.getPropertyValue("--t3plus-ui"), root.style.getPropertyValue("--t3plus-ui-foreground")] };
};
const T3S_OWN = [false, "", ""];

test("theme accents follow selection and respect Match colors", async () => {
  const { app, read } = await start({});
  assert.equal(read()[1], "#a5b4fc");
  await app.actions.setTheme("dither");
  assert.equal(read()[1], "#64eca2");
  await app.actions.setMatchColors(false);
  assert.deepEqual(read(), T3S_OWN);
  await app.actions.setMatchColors(true);
  await app.actions.setEnabled(false);
  assert.deepEqual(read(), T3S_OWN);
  app.stop();
  assert.deepEqual(read(), T3S_OWN);
});
