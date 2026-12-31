// The desktop build's stand-in for the chrome.* calls dither-code makes. In T3's desktop
// app dither-code is part of the page (docs/desktop.md), not an extension: there is no
// extension storage, no Chrome Sync and no background worker. build.mjs injects
// this module's `chrome` wherever src/ refers to the global one, so the page's
// own globals are never touched.
import { openPageStore } from "./pageStore.js";
import { ASSET_BASE } from "./paths.js";
import { createStaleNotice } from "./staleNotice.js";
import { historyRequest } from "./historyClient.js";

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/** chrome.storage.local and chrome.storage.onChanged over a page store. */
export function createStorage(store) {
  const listeners = new Set();
  const emit = (changes) => {
    if (!Object.keys(changes).length) return;
    for (const listener of [...listeners]) listener(changes, "local");
  };
  const list = (keys) => (keys === undefined || keys === null ? [] : [].concat(keys));
  // One write at a time, so each change reports the value it really replaced.
  let queue = Promise.resolve();
  const inTurn = (work) => {
    const done = queue.then(work);
    queue = done.catch(() => {});
    return done;
  };
  const local = {
    /** One key or a list of keys, like the calls dither-code makes. */
    async get(keys) {
      const out = {};
      const wanted = list(keys);
      const values = await store.get(wanted);
      wanted.forEach((key, i) => { if (values[i] !== undefined) out[key] = clone(values[i]); });
      return out;
    },
    set: (items) => inTurn(async () => {
      const next = Object.entries(clone(items)); // as JSON, like chrome.storage: undefined is dropped
      const before = await store.get(next.map(([key]) => key));
      await store.set(next);
      const changes = {};
      next.forEach(([key, newValue], i) => {
        if (JSON.stringify(before[i]) !== JSON.stringify(newValue)) changes[key] = { oldValue: before[i], newValue: clone(newValue) };
      });
      emit(changes);
    }),
    remove: (keys) => inTurn(async () => {
      const gone = list(keys);
      const before = await store.get(gone);
      await store.remove(gone);
      emit(Object.fromEntries(gone.flatMap((key, i) => (before[i] === undefined ? [] : [[key, { oldValue: before[i], newValue: undefined }]]))));
    }),
  };
  return {
    local,
    sync: undefined, // backup.js then keeps only its copy in the page's localStorage
    onChanged: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) },
  };
}

/** The part of chrome.runtime dither-code uses. Nothing answers messages: feeds, tasks and the calendar need the extension. */
export function createRuntime(version) {
  return {
    id: "t3plus-desktop",
    lastError: undefined,
    getURL: (path) => ASSET_BASE + String(path).replace(/^\/+/, ""),
    getManifest: () => ({ version }),
    sendMessage(_message, callback) {
      const reply = Promise.resolve({ ok: false, status: 0, error: "Not available in the T3 desktop app." });
      if (callback) reply.then(callback);
      return reply;
    },
  };
}

const storage = createStorage(openPageStore(globalThis));

export const chrome = {
  runtime: createRuntime(typeof __T3PLUS_VERSION__ === "string" ? __T3PLUS_VERSION__ : "0.0.0"),
  storage,
  /** Not a Chrome API: only this build has it (src/content/index.js). */
  t3plusStaleNotice: createStaleNotice({ win: globalThis, area: storage.local }),
  lippHistoryRequest: historyRequest,
};
