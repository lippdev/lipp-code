import assert from "node:assert/strict";
import { test } from "node:test";
import { T3PLUS } from "../src/config.js";
import { providerKind } from "../src/homeData.js";
import { createApp, createDom } from "./helpers.js";

test("providerKind reads the composer's model picker label", () => {
  assert.equal(providerKind("Claude Opus 5.5, High"), "claude");
  assert.equal(providerKind("Fable 5.1"), "claude");
  assert.equal(providerKind("GPT-6.1 Sol, High"), "codex");
  assert.equal(providerKind("Codex Mini"), "codex");
  assert.equal(providerKind("Gemini 3 Pro"), null);
  assert.equal(providerKind(null), null);
});

// ThreadDetailsPanel: the card with T3's "Usage limits" section, and the composer's model picker.
const detailsHtml = (model) => `
  <aside data-workspace-area="details"><div data-thread-details-card="true" class="dropdown-glass">
    <section aria-label="Workspace"><div></div><div>studio-mac</div></section>
    <section aria-label="Usage limits"><div class="hidden"><h3>Usage limits</h3></div>
      <div class="grid" id="t3-usage-rows"><div aria-label="Weekly: 58% left">Weekly 58%</div></div></section>
  </div></aside>
  <div data-chat-composer-footer="true"><button data-chat-provider-model-picker="true" aria-label="${model}">${model}</button></div>`;

test("thread details: the current provider's pool replaces T3's usage rows; other providers keep T3's", async () => {
  const dom = createDom("/env1/a1", detailsHtml("Claude Opus 5.5, High"));
  const doc = dom.window.document;
  const { app } = createApp(dom, undefined, { homeFeed: { readCache: async () => null, load: async () => null } });
  await app.start();
  app.watcher.flush();
  const section = doc.querySelector('section[aria-label="Usage limits"]');
  assert.equal(section.getAttribute(T3PLUS.detailsPoolAttr), "claude");
  const pool = section.querySelector(".t3plus-details-pool");
  assert.ok(pool, "pool inserted into T3's section");
  assert.equal(pool.querySelector(".t3plus-w").getAttribute("aria-label"), "Claude pool");
  assert.ok(doc.getElementById("t3-usage-rows"), "T3's rows stay in the DOM (hidden by CSS)");

  // Without a selected account, retain the native limits until the picker resolves.
  doc.querySelector("[data-chat-provider-model-picker]").setAttribute("aria-label", "GPT-6.1 Sol, High");
  app.watcher.flush();
  assert.equal(section.hasAttribute(T3PLUS.detailsPoolAttr), false);
  assert.ok(pool.hidden);
  assert.equal(pool.textContent, "");
  const entry = { instanceId: "work", driverKind: "codex", displayName: "Work",
    snapshot: { usageLimits: { windows: [{ kind: "weekly", usedPercent: 22 }] } } };
  doc.querySelector("[data-chat-provider-model-picker]").__reactFiber$test = {
    memoizedProps: { activeInstanceId: "work", instanceEntries: [entry] },
  };
  app.watcher.flush();
  assert.equal(section.getAttribute(T3PLUS.detailsPoolAttr), "codex");
  assert.ok(!pool.hidden);
  assert.equal(pool.querySelector(".t3plus-w-big-num").textContent, "78%");
  delete doc.querySelector("[data-chat-provider-model-picker]").__reactFiber$test;

  // A provider without a pool: T3's own rows.
  doc.querySelector("[data-chat-provider-model-picker]").setAttribute("aria-label", "Gemini 3 Pro");
  app.watcher.flush();
  assert.ok(!section.hasAttribute(T3PLUS.detailsPoolAttr));
  assert.equal(section.querySelector(".t3plus-details-pool"), null);

  app.stop();
});

test("thread details pool follows the Home widgets setting and is cleaned up on stop", async () => {
  const dom = createDom("/env1/a1", detailsHtml("Claude Opus 5.5, High"));
  const doc = dom.window.document;
  const { app } = createApp(dom, undefined, { homeFeed: { readCache: async () => null, load: async () => null } });
  await app.start();
  app.watcher.flush();
  assert.ok(doc.querySelector(".t3plus-details-pool"));
  app.actions.setHomeWidgets(false);
  await new Promise((r) => setTimeout(r, 0));
  app.watcher.flush();
  assert.equal(doc.querySelector(".t3plus-details-pool"), null);
  app.stop();
  assert.equal(doc.querySelector(`[${T3PLUS.detailsPoolAttr}]`), null);
});

test("on the new-thread page usage limits are hidden by a mark on T3's section, not a rule keyed on <html>", async () => {
  const hero = `<div data-chat-composer-overlay="true" class="absolute inset-0"><div data-chat-composer-stack="true"></div></div>`;
  const dom = createDom("/draft/d1", detailsHtml("Claude Opus 5.5, High") + hero);
  const doc = dom.window.document;
  const { app } = createApp(dom, undefined, { homeFeed: { readCache: async () => null, load: async () => null } });
  await app.start();
  app.watcher.flush();
  const section = doc.querySelector('section[aria-label="Usage limits"]');
  assert.ok(doc.documentElement.hasAttribute(T3PLUS.homeAttr));
  assert.equal(section.hasAttribute(T3PLUS.usageHiddenAttr), true);
  // Leaving the new-thread page shows them again.
  doc.querySelector("[data-chat-composer-overlay]").className = "absolute inset-x-0 bottom-0";
  app.watcher.flush();
  assert.equal(section.hasAttribute(T3PLUS.usageHiddenAttr), false);
  // A section T3 renders after the switch is marked from the observer callback, before paint.
  doc.querySelector("[data-chat-composer-overlay]").className = "absolute inset-0";
  app.watcher.flush();
  const late = section.cloneNode(true);
  late.removeAttribute(T3PLUS.usageHiddenAttr);
  section.replaceWith(late);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(late.hasAttribute(T3PLUS.usageHiddenAttr), true);
  app.stop();
  assert.equal(doc.querySelector(`[${T3PLUS.usageHiddenAttr}]`), null);
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../src/styles/content.css", import.meta.url), "utf8");
  assert.match(css, /section\[data-t3plus-usage-hidden\] \{\s*display: none !important;/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /html\[data-t3plus-home\]/, "no rule keyed on <html>'s home attribute");
});

test("thread details without T3's usage section get the provider's pool as their last section", async () => {
  const html = detailsHtml("Claude Opus 5.5, High").replace(/<section aria-label="Usage limits">[\s\S]*?<\/section>/, "");
  const dom = createDom("/env1/a1", html);
  const doc = dom.window.document;
  const { app } = createApp(dom, undefined, { homeFeed: { readCache: async () => null, load: async () => null } });
  await app.start();
  app.watcher.flush();
  const pool = doc.querySelector(".t3plus-details-pool");
  assert.ok(pool, "pool added");
  assert.ok(pool.hasAttribute("data-standalone"));
  assert.equal(pool.querySelector(".t3plus-w").getAttribute("aria-label"), "Claude pool");
  assert.equal(doc.querySelector(`[${T3PLUS.detailsPoolAttr}]`), null, "no native section to hide");
  doc.querySelector("[data-chat-provider-model-picker]").setAttribute("aria-label", "GPT-6.1 Sol, High");
  app.watcher.flush();
  assert.ok(pool.hidden);
  assert.equal(pool.textContent, "");
  app.stop();
  assert.equal(doc.querySelector(".t3plus-details-pool"), null);
});

test("thread details keep T3's usage rows when no home feed is set up", async () => {
  const dom = createDom("/env1/a1", "");
  dom.window.document.body.innerHTML = `<div data-thread-details-card><div><section aria-label="Usage limits"><p>T3's rows</p></section></div></div><button data-chat-provider-model-picker aria-label="Claude Opus 5.6"></button>`;
  const { app } = createApp(dom, undefined, { homeFeed: null });
  try {
    await app.start();
    app.watcher.flush();
    assert.equal(dom.window.document.querySelector(".t3plus-details-pool"), null);
  } finally {
    app.stop();
    dom.window.close();
  }
});
