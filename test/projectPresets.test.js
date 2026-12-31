import assert from "node:assert/strict";
import test from "node:test";
import { createApp, createDom, createFakeChromeStorage, sidebarHtml, settle } from "./helpers.js";
import { scanSidebar, computeProfileVisibility } from "../src/sidebar.js";
import { createPresetStore, DAY, filterProjects, normalizePresets, projectIndex, selection } from "../src/projectPresets.js";

const api = "github.com/acme/api";
const web = "github.com/acme/web";
const notes = "/home/me/notes";
const now = Date.parse("2026-09-20T12:00Z");
function props(row, data) {
  row.__reactFiber$test = { memoizedProps: data };
}

test("recent activity includes collapsed folders, never treats a visit as work, and keeps all threads of a matching project", () => {
  const dom = createDom("/", sidebarHtml());
  const doc = dom.window.document;
  const more = doc.createElement("li");
  more.innerHTML = '<button data-sidebar-row="folder:github.com/acme/web:more" data-sidebar-parent="folder:github.com/acme/web">Show more</button>';
  doc.querySelector("ul").append(more);
  const scan = scanSidebar(doc);
  assert.equal(scan.folders.size, 3);
  props(scan.folders.get(web).row, { group: { projectKey: web }, hiddenThreads: [{ latestUserMessageAt: new Date(now - 4 * DAY).toISOString() }] });
  props(scan.threads.find(t => t.key === "env1:a1").row, { thread: { id: "a1", environmentId: "env1", latestRun: { completedAt: now - DAY } } });
  props(scan.threads.find(t => t.key === "env2:n1").row, { thread: { id: "n1", environmentId: "env2", lastVisitedAt: now, latestUserMessageAt: now - 7 * DAY } });
  const index = projectIndex(scan);
  const recent = days => selection(index, { active: days, presets: [] }, now);
  assert.deepEqual([...recent("3d")], [api]);
  assert.deepEqual([...recent("7d")], [api, web]);
  const visibility = computeProfileVisibility(scan, null);
  filterProjects(scan, visibility, index, recent("3d"));
  assert.ok(visibility.hidden.has(more));
  assert.equal(visibility.hidden.has(scan.threads.find(t => t.key === "env1:a2").li), false);
  dom.window.close();
});

test("overlapping presets use exact keys even when two folders have the same name", () => {
  const state = normalizePresets({ active: "clients", presets: [
    { id: "clients", name: "Clientes", projects: [api, web, api] },
    { id: "personal", name: "Pessoal", projects: [web, notes] },
  ] });
  const keys = selection({}, state, now);
  assert.ok(keys.has(web) && !keys.has("/other/web"));
  assert.ok(selection({}, { ...state, active: "personal" }, now).has(web));
  assert.equal(normalizePresets({ active: "deleted", presets: [null, { id: "all" }] }).active, "all");
});

test("a previously selected preset stays saved without filtering the sidebar", async t => {
  const storage = createFakeChromeStorage();
  const presetStore = createPresetStore(storage.area, storage.onChanged);
  const previous = { active: "work", presets: [{ id: "work", name: "Work", projects: [api] }] };
  await presetStore.save(previous);
  const dom = createDom("/env1/a1", sidebarHtml());
  const { app } = createApp(dom, storage, { presetStore });
  t.after(() => { app.stop(); dom.window.close(); });
  await app.start();
  await settle();
  app.watcher.flush();
  const doc = dom.window.document;
  assert.equal(doc.querySelector("#lipp-project-filter"), null);
  assert.ok(!doc.querySelector('[data-thread-item="env2:n1"]').hidden);
  assert.deepEqual(await presetStore.load(), previous);
});
