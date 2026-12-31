// Live sidebar-row check against real T3 rows, in an agent-owned tab of
// General agent Chrome. Loads the built dist/ (content.css and content.js,
// with an in-memory chrome.* stub and legacy settings) into the
// tab, then checks that native rows remain visible and unmodified.
// Run it on both T3 web builds, which render different row markup:
//   https://app.t3.codes/          (Latest)
//   https://nightly.app.t3.codes/  (Nightly: wrapped top line, h-5 title line, dir on <html>)
// Nothing is written to T3; Lipp Code settings live in the stub for this tab only.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { STORAGE_KEYS } from "../src/config.js";
import { connectCdp, parseArgs, wait } from "./cdp.mjs";

if (process.argv.includes("--help")) {
  console.log(`Run from the repository root after npm run build, with Node 22 or newer:
  node tools/liveRows.mjs --cdp http://127.0.0.1:9334 --target <owned T3 tab's target id>

The tab must already show T3's sidebar (app.t3.codes or nightly.app.t3.codes)
with the Working and Settled shelves open. It is reloaded first. Exit code 1
lists every row that breaks the layout.`);
  process.exit(0);
}
const args = parseArgs();
for (const name of ["cdp", "target"]) assert.ok(args[name], `Missing --${name}`);

const css = await readFile(new URL("../dist/content.css", import.meta.url), "utf8");
const js = await readFile(new URL("../dist/content.js", import.meta.url), "utf8");

const cdp = await connectCdp(args.cdp);
let { sessionId } = await cdp.send("Target.attachToTarget", { targetId: args.target, flatten: true });
const evaluate = async (expression) => {
  const result = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (result.exceptionDetails) throw new Error(`Evaluation failed: ${JSON.stringify(result.exceptionDetails).slice(0, 400)}`);
  return result.result.value;
};

// A fresh page, so no earlier Lipp Code copy is running. The session that sent the
// reload can hang on later evaluations, so a new one is attached, and each
// poll gets its own short deadline.
// A background tab pauses requestAnimationFrame, so Lipp Code would never render.
await cdp.send("Target.activateTarget", { targetId: args.target });
await cdp.send("Page.reload", {}, sessionId);
await cdp.send("Target.detachFromTarget", { sessionId });
await new Promise((resolve) => setTimeout(resolve, 3000));
({ sessionId } = await cdp.send("Target.attachToTarget", { targetId: args.target, flatten: true }));
const poll = (expression) => Promise.race([evaluate(expression), new Promise((resolve) => setTimeout(() => resolve(false), 2000))]).catch(() => false);
await wait(() => poll("document.querySelectorAll('[data-sidebar-row]').length > 3"), "T3 sidebar renders", { timeoutMs: 30000, intervalMs: 500 });
await new Promise((resolve) => setTimeout(resolve, 1500));
const origin = await evaluate("location.origin");
assert.match(origin, /^https:\/\/(nightly\.)?app\.t3\.codes$/, "Only a T3 tab");

// Compare only stable structural properties. Thread status, time and order can change on their own.
const visibleRows = `Array.from(document.querySelectorAll("[data-sidebar-row]"))
  .filter((row) => row.getClientRects().length && !row.closest("[hidden]"))
  .map((row) => row.getAttribute("data-sidebar-row"))
  .filter((key) => key && !key.startsWith("shelf:"))`;
const before = await evaluate(visibleRows);
assert.ok(before.length, "Open the sidebar with visible threads before running the check.");
await evaluate(`(() => {
  const mem = new Map([[${JSON.stringify(STORAGE_KEYS.settings)}, { version: 3, sidebar: { profiles: true, bots: true, compactHeader: true, titleFirst: true } }]]);
  const listeners = new Set();
  window.chrome = {
    runtime: { id: "t3plus-live-rows", lastError: undefined, getURL: (p) => "about:blank#" + p,
      sendMessage(message, callback) {
        const response = { ok: false, status: 404 };
        return new Promise((resolve) => setTimeout(() => { callback?.(response); resolve(response); }, 0));
      } },
    storage: { local: {
      async get(key) { return mem.has(key) ? { [key]: mem.get(key) } : {}; },
      async set(items) { const changes = {}; for (const [k, v] of Object.entries(items)) { changes[k] = { oldValue: mem.get(k), newValue: v }; mem.set(k, v); } for (const l of listeners) l(changes, "local"); },
      async remove(key) { mem.delete(key); } },
      onChanged: { addListener: (f) => listeners.add(f), removeListener: (f) => listeners.delete(f) } },
  };
  const style = document.createElement("style");
  style.textContent = ${JSON.stringify(css)};
  document.head.append(style);
})()`);
await evaluate(`${js}\n;0`);

await wait(() => poll("document.documentElement.hasAttribute('data-lipp-style')"), "Lipp Code starts");
await new Promise((resolve) => setTimeout(resolve, 1500));
const after = new Set(await evaluate(visibleRows));
const decorations = await evaluate(`document.querySelectorAll([
  "[data-t3plus-group]", "[data-t3plus-bot]", ".t3plus-bot-avatar", ".t3plus-profilebar",
  "html[data-t3plus-title-first]", "html[data-t3plus-compact-sidebar]",
].join(",")).length`);
await cdp.send("Target.detachFromTarget", { sessionId });
cdp.close();

assert.equal(decorations, 0, "Legacy preferences must not decorate the sidebar.");
assert.equal(before.filter((key) => !after.has(key)).length, 0, "All previously visible threads should remain visible.");
console.log(`${origin} preserved ${before.length} native sidebar rows with legacy preferences.`);
