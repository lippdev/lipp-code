import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { STORAGE_KEYS, T3PLUS } from "../src/config.js";
import { createApp, createDom, createFakeRemote, SAMPLE_CONFIG, sidebarHtml } from "./helpers.js";

for (const folders of [true, false]) {
  test(`native sidebar preserves T3's ${folders ? "folder" : "flat"} list with legacy preferences`, async () => {
    const dom = createDom("/env1/bot1", sidebarHtml({ folders, currentKey: "env1:bot1" }));
    const doc = dom.window.document;
    const sidebar = doc.querySelector('[data-slot="sidebar-inner"]');
    sidebar.insertAdjacentHTML("afterbegin", '<div><a aria-label="T3 Code home">T3</a></div>');
    const before = sidebar.outerHTML;
    const { app, storage } = createApp(dom, undefined, {
      remote: createFakeRemote(SAMPLE_CONFIG),
    });
    const old = { version: 3, sidebar: { profiles: true, bots: true, titleFirst: true, compactHeader: true } };
    await storage.area.set({ [STORAGE_KEYS.settings]: old });
    try {
      await app.start();
      app.watcher.flush();
      assert.equal(sidebar.outerHTML, before);
      const replaced = sidebar.cloneNode(true);
      sidebar.replaceWith(replaced);
      await storage.area.set({ [STORAGE_KEYS.settings]: old });
      app.watcher.flush();
      assert.equal(replaced.outerHTML, before);
      for (const key of [T3PLUS.titleFirstAttr, T3PLUS.compactAttr, T3PLUS.controlInHeaderAttr, "data-t3plus-sidebar"]) {
        assert.equal(doc.documentElement.hasAttribute(key), false, key);
      }
      assert.doesNotMatch(app.panel.element.textContent, /Bot faces|Profile tabs|Title first|Compact sidebar header|Routine groups/);
      assert.match(app.panel.element.textContent, /Usage graphs/);
    } finally {
      app.stop();
      dom.window.close();
    }
  });
}

test("the compact layout is an optional preset, separate from the extension's CSS", async () => {
  const css = await readFile(new URL("../src/styles/content.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /data-sidebar-row|data-thread-item|sidebar-row-(outline|folder|card)/);
  const preset = JSON.parse(await readFile(new URL("../presets/compact-sidebar.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(preset), ["sidebarRowLayout"]);
  assert.deepEqual(preset.sidebarRowLayout.top, ["title:truncate", "time"]);
  assert.deepEqual(preset.sidebarRowLayout.middle, []);
  assert.deepEqual(preset.sidebarRowLayout.bottom, ["projectIcon", "projectName", "spacer", "agents"]);
});
