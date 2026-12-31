import assert from "node:assert/strict";
import { test } from "node:test";
import { STORAGE_KEYS } from "../src/config.js";
import { defaultSettings, normalizeSettings } from "../src/settings.js";
import { THEMES, themeOf, withTheme } from "../src/themes.js";
import { createApp, createDom, createFakeChromeStorage, settle, T3_APPEARANCE_HTML } from "./helpers.js";

test("three fixed styles survive normalization and preserve unrelated settings", () => {
  assert.deepEqual(THEMES.map(t => t.label), ["OLED", "Glass", "Dither"]);
  assert.equal(themeOf(defaultSettings()), "oled");
  for (const { id } of THEMES) {
    const settings = defaultSettings();
    const saved = normalizeSettings(JSON.parse(JSON.stringify(withTheme(settings, id))));
    assert.equal(themeOf(saved), id);
    assert.deepEqual(saved.sidebar, settings.sidebar);
    assert.equal(saved.glass.enabled, id !== "oled");
  }
});

test("theme selection updates the preview, persists and reloads", async (t) => {
  const storage = createFakeChromeStorage();
  for (const pass of [1, 2]) {
    const dom = createDom("/settings/appearance", T3_APPEARANCE_HTML);
    const { app } = createApp(dom, storage);
    t.after(() => app.stop());
    await app.start();
    const doc = dom.window.document;
    const inputs = [...doc.querySelectorAll(".t3plus-themes input")];
    assert.equal(inputs.length, 3);
    assert.equal(inputs.find(i => i.checked).value, pass === 1 ? "oled" : "dither");
    for (const input of inputs) {
      input.click();
      await settle();
      assert.equal(doc.documentElement.dataset.lippStyle, input.value);
      assert.equal(doc.querySelector(".t3plus-preview").dataset.lippStyle, input.value);
      assert.equal(themeOf(storage.area.data.get(STORAGE_KEYS.settings) ?? defaultSettings()), input.value);
    }
    app.stop();
  }
});
