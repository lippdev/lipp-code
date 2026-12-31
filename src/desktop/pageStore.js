// A small key-value store in the page's own storage, for the desktop build.
// IndexedDB, not localStorage: T3 keeps its drafts and settings in the same
// localStorage, and an uploaded background could fill it for both.
const DATABASE = "t3plus";
const TABLE = "values";

const request = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

/** Lost on reload. Used when the page has no usable IndexedDB; backup.js still keeps the small settings. */
export function createMemoryStore() {
  const data = new Map();
  return {
    get: async (keys) => keys.map((key) => data.get(key)),
    set: async (entries) => { for (const [key, value] of entries) data.set(key, value); },
    remove: async (keys) => { for (const key of keys) data.delete(key); },
  };
}

function createDatabaseStore(db) {
  const run = async (mode, work) => {
    const tx = db.transaction(TABLE, mode);
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("Page storage failed."));
    });
    const [result] = await Promise.all([work(tx.objectStore(TABLE)), done]);
    return result;
  };
  return {
    get: (keys) => (keys.length ? run("readonly", (table) => Promise.all(keys.map((key) => request(table.get(key))))) : Promise.resolve([])),
    set: (entries) => run("readwrite", (table) => Promise.all(entries.map(([key, value]) => request(table.put(value, key))))),
    remove: (keys) => run("readwrite", (table) => Promise.all(keys.map((key) => request(table.delete(key))))),
  };
}

/** Opens on first use. */
export function openPageStore(win) {
  let opening = null;
  const open = () => (opening ??= (async () => {
    const req = win.indexedDB.open(DATABASE, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(TABLE);
    return createDatabaseStore(await request(req));
  })().catch((error) => {
    win.console?.warn?.("Lipp Code: page storage is unavailable, so changes last until the next reload", error);
    return createMemoryStore();
  }));
  return {
    get: async (keys) => (await open()).get(keys),
    set: async (entries) => (await open()).set(entries),
    remove: async (keys) => (await open()).remove(keys),
  };
}
