import assert from "node:assert/strict";
import { test } from "node:test";
import { REBUILD_COMMAND } from "../src/desktop/command.js";
import { createStorage } from "../src/desktop/chrome.js";
import { createMemoryStore } from "../src/desktop/pageStore.js";
import { MARKER_PATH } from "../src/desktop/paths.js";
import { createStaleNotice } from "../src/desktop/staleNotice.js";
import { MARKER } from "../tools/desktop/stamp.mjs";
import { T3_APPEARANCE_HTML, createApp, createDom, settle } from "./helpers.js";

const page = ({ made = "0.1.18", running = "0.1.19", bridge } = {}) => ({
  desktopBridge: bridge === undefined ? { getUpdateState: async () => ({ currentVersion: running }) } : bridge,
  fetch: async (path) => ({ json: async () => (path === MARKER_PATH ? { t3Version: made } : assert.fail(path)) }),
});

test("the notice shows only for two known, different versions, until that pair is dismissed", async () => {
  assert.equal(MARKER_PATH, `/${MARKER}`);
  const area = createStorage(createMemoryStore()).local;
  const read = (options) => createStaleNotice({ win: page(options), area }).read();
  assert.equal(await read({ made: "0.1.19" }), null);
  assert.equal(await read({ bridge: null }), null, "no bridge");
  assert.equal(await read({ bridge: {} }), null, "a bridge without it");
  assert.equal(await read({ running: undefined, made: "" }), null);
  assert.equal(await read({ running: "<b>" }), null);
  const stale = await read();
  assert.deepEqual(stale, { made: "0.1.18", running: "0.1.19" });
  await createStaleNotice({ win: page(), area }).dismiss(stale);
  assert.equal(await read(), null);
  assert.deepEqual(await read({ running: "0.1.20" }), { made: "0.1.18", running: "0.1.20" }, "the next update shows it again");
});

test("app: one line with the command on the Lipp Code page, and Dismiss hides it; never in the extension", async () => {
  for (const desktop of [true, false]) {
    const dom = createDom("/settings/appearance", T3_APPEARANCE_HTML);
    const dismissed = [];
    const staleNotice = { read: async () => ({ made: "0.1.18", running: "0.1.19" }), dismiss: async (pair) => dismissed.push(pair) };
    const { app } = createApp(dom, undefined, desktop ? { staleNotice } : {});
    try {
      await app.start();
      app.watcher.flush();
      await settle();
      const find = () => dom.window.document.querySelector(".t3plus-stale");
      const notice = find();
      assert.equal(Boolean(notice), desktop);
      if (!desktop) continue;
      assert.match(notice.textContent, /now 0\.1\.19.*made from 0\.1\.18/);
      assert.equal(notice.querySelector("code").textContent, REBUILD_COMMAND);
      notice.querySelector("button").click();
      await settle();
      assert.equal(find(), null);
      assert.deepEqual(dismissed, [{ made: "0.1.18", running: "0.1.19" }]);
    } finally { app.stop(); dom.window.close(); }
  }
});
