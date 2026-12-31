import test from "node:test";
import assert from "node:assert/strict";
import { createActivityStore, groupOf } from "../src/activitySidebar.js";
import { createPresetStore } from "../src/projectPresets.js";
import { STORAGE_KEYS } from "../src/config.js";
import { createDom, createApp, createFakeChromeStorage, settle, sidebarHtml } from "./helpers.js";

test("local calendar boundaries, requests, pinned and settled groups", () => {
  const now = new Date(2026, 10, 1, 0, 2);
  const at = new Date(2026, 9, 31, 23, 56).getTime();
  const group = props => groupOf({ at, ...props }, now);
  assert.equal(group({}), "yesterday");
  assert.equal(group({ at: +now }), "today");
  assert.equal(group({ at: 0 }), "undated");
  assert.equal(group({ at: new Date(2026, 9, 29).getTime() }), "older");
  assert.equal(group({ status: "attention", pinned: true }), "attention");
  assert.equal(group({ status: "waiting" }), "attention");
  assert.equal(group({ status: "working" }), "working");
  assert.equal(group({ pinned: true }), "pinned");
  assert.equal(group({ settled: true }), "saved");
});

const setup = async (t, storage = createFakeChromeStorage(), teamRequest) => {
  const dom = createDom("/env1/a1", sidebarHtml({ currentKey: "env1:a1" }));
  const doc = dom.window.document;
  const presetStore = createPresetStore(storage.area, storage.onChanged);
  const activityStore = createActivityStore(storage.area, storage.onChanged);
  const { app } = createApp(dom, storage, { activityStore, presetStore, teamRequest });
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
  assert.equal(doc.querySelectorAll(".la-person").length, 1);
  assert.equal(doc.querySelector(".la-count").textContent, "2");
  assert.equal(doc.querySelector('[data-group="attention"]').textContent, "Esperando você1");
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
  doc.querySelector('[data-group="working"]').click();
  await flush();
  assert.ok((await activityStore.load()).folded.includes("working"));
  assert.equal(doc.querySelector('[data-key="env1:bot1"]'), null);
  doc.querySelector("#lipp-activity-tools button").click();
  await flush();
  assert.equal(doc.querySelectorAll(".la-row").length, 1);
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

test("unlinked team member opens a chat and drafts use their original click handler", async t => {
  const storage = createFakeChromeStorage();
  await storage.area.set({ [STORAGE_KEYS.botTeam]: [{ id: "helper", name: "Revisão" }] });
  const { doc, native, flush } = await setup(t, storage);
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
  doc.querySelector('[data-person="helper"]').click();
  assert.ok(doc.querySelector("#lipp-bot-chat[open] textarea"));
  assert.equal(doc.querySelector("#lipp-bots[open]"), null);
});

test("Activity merges settled, empty and live threads, filters by project and opens them through Map", async t => {
  const storage = createFakeChromeStorage();
  await storage.area.set({ [STORAGE_KEYS.activityView]: { mode: "recent", folded: ["done"] } });
  const request = async action => {
    assert.equal(action, "history");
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
  assert.match(get('[data-group="saved"]').textContent, /Guardadas1/);
  assert.ok(get('[data-key="env1:old"]'));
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

test("avatar sends only on submit and reuses the linked T3 conversation", async t => {
  const storage = createFakeChromeStorage();
  await storage.area.set({ [STORAGE_KEYS.botTeam]: [{ id: "helper", name: "Revisão", instructions: "Leia os testes" }] });
  const sent = [];
  const request = async (action, data) => {
    if (action === "chat") sent.push(data);
    return { environmentId: "env1", threadId: "created", rows: [], projects: [{ id: "one", title: "API" }] };
  };
  const { doc, flush } = await setup(t, storage, request);
  const avatar = () => doc.querySelector('[data-person="helper"]');
  avatar().click();
  await flush();
  const input = doc.querySelector("#lipp-bot-chat textarea");
  input.value = "O que mudou?";
  input.dispatchEvent(new doc.defaultView.Event("input"));
  assert.equal(sent.length, 0);
  doc.querySelector('#lipp-bot-chat button[type="submit"]').click();
  await flush();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].projectId, "one");
  assert.match(sent[0].prompt, /Leia os testes/);
  assert.match(sent[0].prompt, /O que mudou/);
  assert.equal(doc.querySelector("#lipp-bot-chat"), null);
  assert.equal(doc.location.pathname, "/env1/created");
  avatar().click();
  await flush();
  assert.equal(doc.querySelector("#lipp-bot-chat"), null);
  assert.equal(sent.length, 1);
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
  const { doc, flush } = await setup(t, createFakeChromeStorage(), async (action, payload) => {
    if (payload.refresh) throw Error("offline");
    return { environmentId: "env1", rows: [{ id: "old", settled: true, title: "Archive", project: "Storefront" }] };
  });
  const refresh = doc.querySelector(".la-controls button");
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
