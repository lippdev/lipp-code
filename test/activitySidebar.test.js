import test from "node:test";
import assert from "node:assert/strict";
import { createActivityStore, groupOf } from "../src/activitySidebar.js";
import { createPresetStore } from "../src/projectPresets.js";
import { STORAGE_KEYS } from "../src/config.js";
import { createDom, createApp, createFakeChromeStorage, settle, sidebarHtml } from "./helpers.js";

test("local calendar boundaries, requests, pinned and settled groups", () => {
  const now = new Date(2026, 10, 1, 0, 2);
  const at = new Date(2026, 9, 31, 23, 56).getTime();
  const group = (props, mode = "activity") => groupOf({ at, ...props }, mode, now);
  assert.equal(group({}), "yesterday");
  assert.equal(group({ at: +now }), "today");
  assert.equal(group({ at: 0 }), "undated");
  assert.equal(group({ at: new Date(2026, 9, 29).getTime() }), "older");
  assert.equal(group({ status: "attention", pinned: true }), "attention");
  assert.equal(group({ status: "waiting" }), "attention");
  assert.equal(group({ status: "working" }), "working");
  assert.equal(group({ status: "working" }, "recent"), "yesterday");
  assert.equal(group({ pinned: true }), "pinned");
  assert.equal(group({ settled: true }), "done");
});

const setup = async (t, storage = createFakeChromeStorage()) => {
  const dom = createDom("/env1/a1", sidebarHtml({ currentKey: "env1:a1" }));
  const doc = dom.window.document;
  const presetStore = createPresetStore(storage.area, storage.onChanged);
  const activityStore = createActivityStore(storage.area, storage.onChanged);
  const { app } = createApp(dom, storage, { activityStore, presetStore });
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

test("unlinked team member opens their profile and drafts use their original click handler", async t => {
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
  assert.ok(doc.querySelector("#lipp-bots[open]"));
});
