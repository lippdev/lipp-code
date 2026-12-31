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

test("full app creates, searches, persists, edits and removes presets without changing the route", async t => {
  const storage = createFakeChromeStorage();
  const presetStore = createPresetStore(storage.area, storage.onChanged);
  const dom = createDom("/env1/w1", sidebarHtml({ currentKey: "env1:w1" }));
  const doc = dom.window.document;
  const { app } = createApp(dom, storage, { presetStore });
  t.after(() => { app.stop(); dom.window.close(); });
  await app.start();
  const route = dom.window.location.href;
  const find = label => doc.querySelector(`#lipp-presets [aria-label="${label}"]`);
  const open = () => doc.querySelector(".lp-trigger").click();
  const flush = async () => { await settle(); app.watcher.flush(); };
  const folder = key => doc.querySelector(`[data-sidebar-row="folder:${key}"]`).closest("li");
  const fill = (label, value) => {
    const field = find(label);
    field.value = value;
    field.dispatchEvent(new dom.window.Event("input"));
  };
  open();
  find("Novo preset").click();
  fill("Nome do preset", "Trabalho");
  find("api").click();
  fill("Buscar projetos", "notes");
  assert.ok(find("api").closest("label").hidden);
  find("notes").click();
  find("Salvar e aplicar").click();
  await flush();
  assert.deepEqual((await presetStore.load()).presets[0].projects, [api, notes]);
  assert.ok(folder(web).hidden && !folder(api).hidden && !folder(notes).hidden);
  assert.equal(dom.window.location.href, route);
  doc.querySelector(".lp-clear").click();
  await flush();
  assert.ok(!folder(web).hidden);
  open();
  find("Editar Trabalho").click();
  fill("Nome do preset", "Equipe");
  find("notes").click();
  find("Salvar e aplicar").click();
  await flush();
  assert.ok(folder(notes).hidden);
  open();
  find("Editar Equipe").click();
  find("Excluir preset").click();
  find("Confirmar exclusão").click();
  await flush();
  assert.deepEqual(await presetStore.load(), { active: "all", presets: [] });
  assert.ok(!folder(notes).hidden);
  assert.equal(doc.querySelectorAll("#lipp-project-filter").length, 1);
});

test("flat rows, shelves and a remounted sidebar follow the saved preset", async t => {
  const storage = createFakeChromeStorage();
  const presetStore = createPresetStore(storage.area, storage.onChanged);
  await presetStore.save({ active: "a", presets: [{ id: "a", name: "Equipe", projects: ["API", "Web"] }] });
  const dom = createDom("/", sidebarHtml({ folders: false }));
  const doc = dom.window.document;
  const { app } = createApp(dom, storage, { presetStore });
  t.after(() => { app.stop(); dom.window.close(); });
  await app.start();
  for (let i = 0; i < 2; i++) {
    assert.ok(doc.querySelector('[data-sidebar-row="shelf:settled"]').closest("li").hidden);
    assert.ok(!doc.querySelector('[data-thread-item="env1:a1"]').hidden);
    assert.equal(doc.querySelector(".lp-trigger").textContent, "Equipe");
    doc.body.innerHTML = sidebarHtml({ folders: false });
    app.watcher.flush();
  }
});

test("missing projects can be cleared and screenshot mode conceals the active selection", async t => {
  const storage = createFakeChromeStorage();
  const presetStore = createPresetStore(storage.area, storage.onChanged);
  await presetStore.save({ active: "absent", presets: [{ id: "absent", name: "Private", projects: ["gone"] }] });
  const dom = createDom("/", sidebarHtml());
  const doc = dom.window.document;
  const { app } = createApp(dom, storage, { presetStore });
  t.after(() => { app.stop(); dom.window.close(); });
  await app.start();
  assert.equal(doc.querySelector(".lp-note").hidden, false);
  doc.querySelector(".lp-trigger").click();
  assert.ok(doc.querySelector("#lipp-presets"));
  await app.actions.setDemo(true);
  app.watcher.flush();
  assert.equal(doc.querySelector("#lipp-presets, #lipp-project-filter"), null);
  assert.equal(doc.querySelector("[data-t3plus-filtered]"), null);
  await app.actions.setDemo(false);
  app.watcher.flush();
  doc.querySelector(".lp-clear").click();
  await settle();
  app.watcher.flush();
  assert.equal(doc.querySelector(".lp-note").hidden, true);
  assert.equal(doc.querySelector("[data-t3plus-filtered]"), null);
});
