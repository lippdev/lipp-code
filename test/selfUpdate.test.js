import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { isNewerVersion, reloadIfFilesChanged, startFileWatch, UPDATE_ALARM, watchForExtensionReload } from "../src/selfUpdate.js";

test("versions compare by number, and malformed versions are never newer", () => {
  assert.equal(isNewerVersion("0.22.0", "0.21.14"), true);
  assert.equal(isNewerVersion("0.21.10", "0.21.9"), true);
  assert.equal(isNewerVersion("1.0.0", "0.99.99"), true);
  assert.equal(isNewerVersion("0.21.14", "0.21.14"), false);
  assert.equal(isNewerVersion("0.21.13", "0.21.14"), false);
  for (const bad of [undefined, "", "1.2", "1.2.3.4", "v1.2.3", "1.2.x"]) assert.equal(isNewerVersion(bad, "0.0.1"), false, String(bad));
});

function fakeRuntime(loaded, onDisk) {
  const runtime = { reloads: 0, fetched: [],
    getManifest: () => ({ version: loaded }),
    getURL: (path) => `chrome-extension://id/${path}`,
    reload: () => { runtime.reloads += 1; } };
  const fetchImpl = async (url, init) => {
    runtime.fetched.push([url, init.cache]);
    if (onDisk instanceof Error) throw onDisk;
    return { json: async () => ({ version: onDisk }) };
  };
  return { runtime, fetchImpl };
}

test("the worker reloads only when the manifest on disk is newer than the running one", async () => {
  let f = fakeRuntime("0.21.14", "0.22.0");
  assert.equal(await reloadIfFilesChanged(f), true);
  assert.equal(f.runtime.reloads, 1);
  assert.deepEqual(f.runtime.fetched, [["chrome-extension://id/manifest.json", "no-store"]]);
  for (const [loaded, disk] of [["0.22.0", "0.22.0"], ["0.22.0", "0.21.14"], ["0.22.0", undefined], ["0.22.0", new Error("half-written")]]) {
    f = fakeRuntime(loaded, disk);
    assert.equal(await reloadIfFilesChanged(f), false);
    assert.equal(f.runtime.reloads, 0);
  }
});

test("the worker checks at start and on its one-minute alarm only", async () => {
  const { runtime, fetchImpl } = fakeRuntime("0.21.14", "0.21.14");
  const alarms = { created: [], listeners: [], create: (name, info) => alarms.created.push([name, info]), onAlarm: { addListener: (fn) => alarms.listeners.push(fn) } };
  await startFileWatch({ runtime, alarms, fetchImpl });
  assert.deepEqual(alarms.created, [[UPDATE_ALARM, { periodInMinutes: 1 }]]);
  assert.equal(runtime.fetched.length, 1);
  await alarms.listeners[0]({ name: "something-else" });
  assert.equal(runtime.fetched.length, 1);
  await alarms.listeners[0]({ name: UPDATE_ALARM });
  assert.equal(runtime.fetched.length, 2);
});

function page(visibility) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "https://app.t3.codes/" });
  const { window } = dom;
  let state = visibility;
  Object.defineProperty(window.document, "visibilityState", { get: () => state });
  const ticks = [];
  const win = { setInterval: (fn) => { ticks.push(fn); return ticks.length; }, clearInterval: (id) => { ticks[id - 1] = null; }, location: { reloads: 0, reload() { this.reloads += 1; } } };
  return { win, doc: window.document, ticks, setVisibility: (value) => { state = value; window.document.dispatchEvent(new window.Event("visibilitychange")); } };
}

test("an orphaned content script reloads a hidden tab at once", () => {
  const p = page("hidden");
  const runtime = { id: "abc" };
  watchForExtensionReload({ win: p.win, doc: p.doc, runtime });
  p.ticks[0]();
  assert.equal(p.win.location.reloads, 0, "still connected");
  delete runtime.id;
  p.ticks[0]();
  assert.equal(p.win.location.reloads, 1);
  assert.equal(p.ticks[0], null, "stops checking");
});

test("a visible tab gets a notice and reloads when it is next hidden, or on Reload", () => {
  const p = page("visible");
  const runtime = {};
  watchForExtensionReload({ win: p.win, doc: p.doc, runtime });
  p.ticks[0]();
  assert.equal(p.win.location.reloads, 0);
  const notice = p.doc.querySelector("[data-t3plus-update-notice]");
  assert.match(notice.textContent, /Lipp Code was updated/);
  notice.querySelector("button").click();
  assert.equal(p.win.location.reloads, 1);
  p.setVisibility("hidden");
  assert.equal(p.win.location.reloads, 2);
});
