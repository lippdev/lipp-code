import test from "node:test";
import assert from "node:assert/strict";
import { createActivityStore, groupOf } from "../src/activitySidebar.js";
import { createPresetStore } from "../src/projectPresets.js";
import { STORAGE_KEYS } from "../src/config.js";
import { createDom, createApp, createFakeChromeStorage, settle, sidebarHtml } from "./helpers.js";

test("Activity groups bots first and the rest by local day, Focus groups by status", () => {
  const now = new Date(2026, 10, 1, 0, 2);
  const at = new Date(2026, 9, 31, 23, 56).getTime();
  const group = (props, mode) => groupOf({ at, ...props }, now, mode);
  assert.equal(group({}), "yesterday");
  assert.equal(group({ at: +now }), "today");
  assert.equal(group({ at: 0 }), "older");
  assert.equal(group({ at: new Date(2026, 9, 29).getTime() }), "older");
  assert.equal(group({ status: "attention", pinned: true }), "yesterday");
  assert.equal(group({ draft: true, at: 0 }), "today");
  assert.equal(group({ settled: true }), "yesterday");
  assert.equal(group({ bot: {}, status: "working" }), "bots");
  assert.equal(group({ bot: {}, settled: true }), "bots");
  assert.equal(group({ bot: {}, status: "working" }, "focus"), "working");
  assert.equal(group({ status: "waiting" }, "focus"), "attention");
  assert.equal(group({ status: "idle" }, "focus"), null);
});

const setup = async (t, storage = createFakeChromeStorage(), historyRequest) => {
  const dom = createDom("/env1/a1", sidebarHtml({ currentKey: "env1:a1" }));
  const doc = dom.window.document;
  const presetStore = createPresetStore(storage.area, storage.onChanged);
  const activityStore = createActivityStore(storage.area, storage.onChanged);
  const { app } = createApp(dom, storage, { activityStore, presetStore, historyRequest });
  const native = doc.querySelector("[data-slot=sidebar-content]");
  const source = doc.querySelector('[data-sidebar-row="env1:a2"]');
  source.setAttribute("aria-label", "Add metrics, Approval, API");
  const folder = doc.querySelector('[data-sidebar-row="folder:github.com/acme/web"]');
  folder.__reactFiber$t = { memoizedProps: {
    group: { projectKey: "github.com/acme/web", displayName: "Storefront" },
    hiddenThreads: [{ environmentId: "env1", id: "more", title: "More work", latestUserMessageAt: new Date().toISOString() }],
  } };
  const flush = async () => { await settle(); app.watcher.flush(); };
  t.after(() => { app.stop(); dom.window.close(); });
  await app.start();
  await flush();
  return { doc, app, native, source, presetStore, activityStore, flush };
};

test("activity list opens native threads, preserves source nodes and respects presets", async t => {
  const { doc, native, source, presetStore, flush, app } = await setup(t);
  assert.ok(native.hasAttribute("data-lipp-replaced"));
  assert.equal(doc.querySelectorAll("#lipp-activity-tools").length, 1);
  assert.ok(doc.querySelector('[data-key="env1:bot1"] .t3plus-bot-swatch'));
  assert.equal(doc.querySelector(".la-count").textContent, "2");
  assert.equal(doc.querySelector(".la-list [data-group]").dataset.group, "bots");
  assert.ok(doc.querySelector('[data-key="env1:a2"] .la-signal'));
  assert.match(doc.querySelector('[data-key="env1:more"]').textContent, /More work/);
  let opens = 0;
  source.addEventListener("click", () => opens++);
  doc.querySelector('[data-key="env1:a2"]').click();
  assert.equal(opens, 1);
  await presetStore.save({ active: "work", presets: [{ id: "work", name: "Trabalho", projects: ["github.com/acme/api"] }] });
  await flush();
  assert.equal(doc.querySelectorAll(".la-row").length, 2);
  assert.equal(doc.querySelector('[data-key="env1:more"]'), null);
  assert.ok(native.contains(source));
  await app.actions.setDemo(true);
  await flush();
  assert.ok(!native.hasAttribute("data-lipp-replaced"));
  assert.equal(doc.querySelector("#lipp-activity"), null);
});

test("folding, focus, native view and cleanup", async t => {
  const { doc, app, native, flush, activityStore } = await setup(t);
  doc.querySelector('[data-group="bots"]').click();
  await flush();
  assert.ok((await activityStore.load()).folded.includes("bots"));
  assert.equal(doc.querySelector('[data-key="env1:bot1"]'), null);
  doc.querySelector("#lipp-activity-tools button").click();
  await flush();
  assert.equal(doc.querySelectorAll(".la-row").length, 2);
  assert.ok(doc.querySelector('[data-group="attention"]'));
  assert.ok(doc.querySelector('[data-group="working"]'));
  doc.querySelector('button[aria-label^="Por projeto"]').click();
  await flush();
  assert.equal((await activityStore.load()).mode, "folders");
  assert.ok(!native.hasAttribute("data-lipp-replaced"));
  assert.equal(doc.querySelector("#lipp-activity"), null);
  doc.querySelector('button[aria-label="Atividade"]').click();
  await flush();
  assert.ok(native.hasAttribute("data-lipp-replaced"));
  app.stop();
  assert.ok(!native.hasAttribute("data-lipp-replaced"));
  assert.equal(doc.querySelector("#lipp-activity-tools"), null);
});

test("marked threads open their original chat and drafts keep their click handler", async t => {
  const { doc, native, flush } = await setup(t);
  const source = doc.querySelector('[data-sidebar-row="env1:bot1"]');
  let clicks = 0;
  source.onclick = () => clicks++;
  const bot = doc.querySelector('[data-key="env1:bot1"]');
  assert.match(bot.textContent, /Orchestrator/);
  assert.doesNotMatch(bot.textContent, /\[\[/);
  bot.click();
  assert.equal(clicks, 1);
  assert.equal(doc.querySelector("#lipp-bots, #lipp-bot-chat, #lipp-bots-launcher"), null);
  assert.equal(doc.querySelectorAll("#lipp-activity-tools button").length, 4);
  const draft = doc.createElement("div");
  draft.dataset.testid = "sidebar-draft-row";
  draft.dataset.sidebarRow = "draft:1";
  draft.textContent = "Esboço";
  native.append(draft);
  let opened = false;
  draft.onclick = () => { opened = true; };
  await flush();
  doc.querySelector('[data-key="draft:1"]').click();
  assert.ok(opened);
});

test("Activity merges settled, empty and live threads, filters by project and opens them through Map", async t => {
  const storage = createFakeChromeStorage();
  await storage.area.set({ [STORAGE_KEYS.activityView]: { mode: "recent", folded: ["done"] } });
  const request = async () => {
    return { environmentId: "env1", rows: [
      { id: "old", title: "Revisão", project: "Storefront", settled: true },
      { id: "zero", title: "", project: "Storefront" },
      { id: "a2", title: "Duplicate", project: "API" },
    ] };
  };
  const { doc, flush, presetStore } = await setup(t, storage, request);
  const get = selector => doc.querySelector("#lipp-activity " + selector);
  assert.ok(doc.querySelector('[aria-label="Atividade"][aria-pressed="true"]'));
  assert.equal(doc.querySelector('#lipp-activity-tools [aria-label="Conversas"]'), null);
  assert.equal(doc.querySelectorAll('[data-key="env1:a2"]').length, 1);
  assert.match(get('[data-key="env1:zero"]').textContent, /Nova conversa/);
  assert.equal(get('[data-group="saved"]'), null);
  assert.ok(get('[data-key="env1:old"]'));
  get(".la-filter-toggle").click();
  get(".la-filters button:nth-child(2)").click();
  await flush();
  assert.equal(doc.querySelectorAll(".la-row").length, 1);
  assert.match(get(".la-row").textContent, /Revisão/);
  const input = get("input");
  input.focus();
  input.value = "revisao";
  input.dispatchEvent(new doc.defaultView.Event("input"));
  await flush();
  assert.equal(doc.activeElement, input);
  assert.equal(get(".la-row").dataset.key, "env1:old");
  doc.querySelector('#lipp-activity-tools [aria-label="Mapa"]').click();
  await flush();
  assert.equal(doc.querySelectorAll(".la-map .la-saved").length, 1);
  get(".la-hub").dispatchEvent(new doc.defaultView.MouseEvent("click"));
  await flush();
  assert.equal(get(".la-row").dataset.key, "env1:old");
  get(".la-thread").dispatchEvent(new doc.defaultView.MouseEvent("click"));
  await flush();
  assert.equal(doc.location.pathname, "/env1/old");
  await presetStore.save({ active: "work", presets: [{ id: "work", name: "API", projects: ["github.com/acme/api"] }] });
  await flush();
  assert.equal(get(".la-thread"), null);
});

test("partial history shows the available chats without a notice", async t => {
  const { doc } = await setup(t, createFakeChromeStorage(), async () => ({
    environmentId: "env1", errors: 1, rows: [{ id: "available", title: "Available", project: "Storefront" }],
  }));
  assert.ok(doc.querySelector('[data-key="env1:available"]'));
  assert.equal(doc.querySelector(".la-history").children.length, 2);
  assert.doesNotMatch(doc.querySelector(".la-history").textContent, /parcial|Falha|Reconecte/i);
});

test("offline refresh is silent and keeps the last history and retry button", async t => {
  const { doc, flush } = await setup(t, createFakeChromeStorage(), async payload => {
    if (payload.refresh) throw Error("offline");
    return { environmentId: "env1", rows: [{ id: "old", settled: true, title: "Archive", project: "Storefront" }] };
  });
  doc.querySelector(".la-filter-toggle").click();
  const refresh = doc.querySelector('[aria-label="Atualizar histórico"]');
  refresh.click();
  await flush();
  assert.equal(doc.querySelector('.la-history [role="status"]'), null);
  assert.ok(doc.querySelector('[data-key="env1:old"]'));
  assert.equal(refresh.disabled, false);
});

test("a sidebar with no open threads can still show local history", async t => {
  const { doc, native, flush } = await setup(t, createFakeChromeStorage(), async () => ({
    environmentId: "env1", rows: [{ id: "only", settled: true, title: "Archive", project: "Storefront" }],
  }));
  const start = doc.createElement("button");
  start.setAttribute("aria-label", "New thread");
  native.closest("[data-slot=sidebar-inner]").prepend(start);
  native.replaceChildren();
  await flush();
  assert.ok(doc.querySelector('[data-key="env1:only"]'));
});

test("compact bot list sits below search and never repeats bots in the timeline", async t => {
  const day = new Date();
  day.setDate(day.getDate() - 1);
  const { doc, flush } = await setup(t, createFakeChromeStorage(), async () => ({
    environmentId: "env1", rows: [
      { id: "game", title: "[[dither-code:bot:v1]] Game Director", project: "Game", settled: true },
      { id: "asset", title: "Assets", project: "Game", updatedAt: day.toISOString() },
    ],
  }));
  const panel = doc.querySelector("#lipp-activity");
  assert.equal(panel.firstElementChild.querySelector("input").type, "search");
  assert.ok(panel.querySelector(".la-filters").hidden);
  assert.deepEqual([...panel.querySelectorAll("[data-group]")].map(el => el.dataset.group),
    ["bots", "today", "yesterday", "older"]);
  assert.equal(panel.querySelectorAll(".la-bot-row").length, 2);
  assert.equal(panel.querySelectorAll('[data-key="env1:game"]').length, 1);
  assert.equal(panel.querySelector(".la-bot-row .la-age"), null);
  assert.equal(panel.querySelector(".la-new"), null);
  const native = doc.querySelector('[data-sidebar-row="env1:bot1"]');
  native.setAttribute("aria-label", native.getAttribute("aria-label").replace("Working", "Done"));
  await flush();
  assert.equal(panel.querySelector('[data-key="env1:bot1"] .la-new').textContent, "novo");
  panel.querySelector(".la-filter-toggle").click();
  assert.equal(panel.querySelector(".la-filters").hidden, false);
  panel.querySelector(".la-filters button:nth-child(3)").click();
  await flush();
  assert.equal(panel.querySelectorAll(".la-row").length, 2);
});
