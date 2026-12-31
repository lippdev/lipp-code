import assert from "node:assert/strict";
import { test } from "node:test";
import { briefing, CHIEF, descendants, normalizeTeam, putMember, removeMember, routineLabel } from "../src/botTeam.js";
import { exportAll, importAll, SYNCED_KEYS } from "../src/backup.js";
import { STORAGE_KEYS, T3PLUS } from "../src/config.js";
import { createApp, createDom, createFakeChromeStorage, settle, sidebarHtml, T3_APPEARANCE_HTML } from "./helpers.js";

const chief = { ...CHIEF, id: "chief", name: "Atlas" };
const team = normalizeTeam([chief, { id: "b", name: "Luna", manager: "chief", thread: "env:thread" },
  { id: "c", name: "Iris", manager: "b" }, { id: "d", name: "Téo", manager: "chief" }]);

test("manager changes and removal preserve a tree with one bot per thread", () => {
  assert.deepEqual([...descendants(team, "chief")], ["chief", "b", "d", "c"]);
  for (const manager of ["chief", "b", "c", "missing"]) {
    assert.throws(() => putMember(team, { ...chief, manager }), /responsável/);
  }
  assert.throws(() => putMember(team, { ...chief, thread: "env:thread" }), /outro bot/);
  assert.throws(() => putMember(team, { id: "new", name: " atlas " }), /nome/);
  assert.throws(() => putMember(team, { id: "new", name: "  " }), /nome/);
  const moved = putMember(team, { ...team[1], manager: "d" });
  assert.equal(moved[1].manager, "d");
  assert.equal(moved[2].manager, "b");
  assert.deepEqual(removeMember(moved, moved[1]).map((m) => m.manager), ["", "d", "chief"]);
  assert.deepEqual(removeMember(team, team[0]).map((m) => m.manager), ["", "b", ""]);
});

test("import rejects malformed links, breaks cycles and keeps profiles out of sync", async () => {
  assert.deepEqual(normalizeTeam(null), []);
  const restored = normalizeTeam([
    { ...chief, manager: "b", thread: "env:thread" }, team[1], team[1],
    null, { id: "x", name: "Demo", manager: "missing", thread: "env:../bad", color: "not-a-color" },
  ]);
  assert.equal(restored.length, 3);
  assert.equal(restored[0].manager, "");
  assert.equal(restored[1].thread, "");
  assert.equal(restored[2].thread, "");
  assert.equal(restored[2].color, "blue");
  assert.ok(!SYNCED_KEYS.includes(STORAGE_KEYS.botTeam));
  const a = createFakeChromeStorage(), b = createFakeChromeStorage();
  await a.area.set({ [STORAGE_KEYS.botTeam]: restored });
  await importAll(b.area, await exportAll(a.area, "1"));
  assert.deepEqual(b.area.data.get(STORAGE_KEYS.botTeam), restored);
});

test("briefings include the direct reporting line and only request a schedule when explicitly copied", () => {
  const prompt = briefing(team, team[0]);
  assert.match(prompt, /Chief of Staff/);
  assert.match(prompt, /Luna, Téo/);
  assert.doesNotMatch(prompt, /Iris|env:thread|recorrente/);
  const b = { ...team[1], routine: "weekdays", time: "08:45", model: "Example", instructions: "Review" };
  assert.match(briefing(team, b), /Atlas/);
  assert.match(briefing(team, b), /Iris/);
  assert.doesNotMatch(briefing(team, b), /08:45/);
  assert.match(briefing(team, b, true), /Segunda a sexta às 08:45/);
  assert.equal(routineLabel({ routine: "interval", minutes: 15 }), "A cada 15 min");
});

async function mount(t, storage = createFakeChromeStorage(), html = sidebarHtml(), path = "/env1/a1") {
  const dom = createDom(path, html);
  const { app } = createApp(dom, storage);
  t.after(() => { app.stop(); dom.window.close(); });
  await app.start();
  app.watcher.flush();
  const doc = dom.window.document;
  const el = (selector) => doc.querySelector(selector);
  const click = (text) => [...doc.querySelectorAll("#lipp-bots button, #t3plus-panel button")].find((b) => b.textContent === text).click();
  const save = async () => { el("#lipp-bots [type=submit]").click(); await settle(); app.watcher.flush(); };
  return { dom, doc, el, click, save, app, storage };
}

test("create, link, persist, reparent and remove without writing thread titles", async (t) => {
  const a = await mount(t);
  const nativeRow = a.el('[data-sidebar-row="env1:a1"]');
  const title = nativeRow.getAttribute("aria-label");
  a.el(".lt-open").click();
  a.click("Criar Chief of Staff");
  a.el('[name="name"]').value = "Atlas";
  a.el('[name="thread"]').value = "env1:a1";
  await a.save();
  assert.ok(nativeRow.hasAttribute(T3PLUS.botAttr));
  assert.equal(nativeRow.getAttribute("aria-label"), title);
  assert.equal(a.app.state.bots.find((b) => b.key === "env1:a1").titleLabel, "Atlas");
  a.click("+ Adicionar subordinado");
  assert.equal(a.el('[name="manager"] option:checked').textContent, "Atlas");
  assert.equal(a.el('[name="thread"] option[value="env1:a1"]'), null);
  a.el('[name="name"]').value = "<img onerror=alert(1)>";
  await a.save();
  assert.equal(a.el(".lt-profile img"), null);
  assert.equal(a.el(".lt-tree ul ul .lt-node strong").textContent, "<img onerror=alert(1)>");
  const b = await mount(t, a.storage);
  b.el(".lt-open").click();
  b.click("Editar");
  assert.equal(b.el('[name="manager"]').options.length, 1);
  b.click("Cancelar");
  b.click("Remover bot");
  b.click("Confirmar remoção");
  await settle();
  a.app.watcher.flush();
  assert.equal(a.el(".lt-tree ul ul"), null);
  assert.equal(a.el(".lt-tree .lt-node strong").textContent, "<img onerror=alert(1)>");
  assert.equal(nativeRow.hasAttribute(T3PLUS.botAttr), false);
  assert.equal(nativeRow.getAttribute("aria-label"), title);
  assert.equal(a.storage.area.data.get(STORAGE_KEYS.botTeam)[0].manager, "");
});

test("the settings entry works without a sidebar, and the editor preserves unsaved work on storage failure", async (t) => {
  const a = await mount(t, undefined, T3_APPEARANCE_HTML, "/settings/appearance");
  const settings = a.doc.getElementById(T3PLUS.panelId);
  [...settings.querySelectorAll("button")].find((b) => b.textContent === "Gerenciar bots").click();
  a.click("Criar outro bot");
  a.el('[name="name"]').value = "Draft";
  a.storage.area.set = async () => { throw new Error("Failed"); };
  await a.save();
  assert.match(a.el(".lt-notice").textContent, /salvar/);
  assert.equal(a.el('[name="name"]').value, "Draft");
  assert.equal(a.el(".lt-node"), null);
});

test("links legacy bots, copies the right prompt, and does not replace a stale edit", async (t) => {
  const a = await mount(t);
  let copied = "";
  Object.defineProperty(a.dom.window.navigator, "clipboard", { value: { writeText: async (text) => { copied = text; } } });
  a.el(".lt-open").click();
  a.el(".lt-import").click();
  assert.equal(a.el('[name="thread"]').value, "env1:bot1");
  assert.equal(a.el('[name="name"]').value, "Orchestrator");
  const routine = a.el('[name="routine"]');
  routine.value = "daily";
  routine.dispatchEvent(new a.dom.window.Event("change"));
  a.el('[name="time"]').value = "14:35";
  await a.save();
  a.click("Copiar pedido de agendamento");
  assert.match(copied, /14:35/);
  a.click("Editar");
  await a.storage.area.set({ [STORAGE_KEYS.botTeam]: team });
  await a.save();
  assert.match(a.el(".lt-notice").textContent, /mudou/);
  assert.deepEqual(a.storage.area.data.get(STORAGE_KEYS.botTeam), team);
  a.click("Cancelar");
  assert.equal(a.doc.querySelectorAll(".lt-node").length, 4);
  a.app.stop();
  assert.equal(a.el("#lipp-bots-launcher, #lipp-bots"), null);
});
test("quick create links the current thread without renaming, then opens T3's own row", async (t) => {
  const a = await mount(t);
  const row = a.el('[data-sidebar-row="env1:a1"]');
  let opened = 0;
  row.addEventListener("click", () => { opened++; });
  a.el(".lt-quick").click();
  a.el('[name="name"]').value = "Nova";
  await a.save();
  a.click("Vincular conversa atual");
  await settle();
  a.app.watcher.flush();
  assert.equal(a.storage.area.data.get(STORAGE_KEYS.botTeam)[0].thread, "env1:a1");
  assert.match(row.getAttribute("aria-description"), /Nova/);
  a.click("Fix login");
  assert.equal(opened, 1);
  assert.equal(a.el("#lipp-bots"), null);
  a.el(".lt-open").click();
  a.click("Editar");
  a.el('[name="thread"]').value = "";
  await a.save();
  assert.equal(row.hasAttribute(T3PLUS.botAttr), false);
  assert.equal(row.getAttribute("aria-label"), "Fix login, Done");
});
