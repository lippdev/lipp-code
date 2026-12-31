import assert from "node:assert/strict";
import { test } from "node:test";
import { createDom, createFakeChromeStorage, settle } from "./helpers.js";
import { createCaptainStore, COLORS, FACES, normalizeDeliveries } from "../src/captainModel.js";
import { SPRITES } from "../src/captainSprites.js";
import { PORTRAITS } from "../src/captainArt.js";
import { captainPortrait } from "../src/captainPanel.js";
import { createCaptains } from "../src/captains.js";
import { STORAGE_KEYS } from "../src/config.js";
import { EXPORTED_KEYS } from "../src/backup.js";

const studio = { id: "studio", key: "env1:plan", name: "Game Developer", face: 3, color: 2, notes: "keep" };
const brand = { id: "brand", key: "env1:brand", name: "Marketing", face: 1, color: 0 };
const heading = (name, key) =>
  '<li><button data-sidebar-row="group:' + key + '" aria-expanded="true"><svg></svg><span dir="ltr">' + name + '</span></button></li>';
const row = (key, title, parent, state) =>
  '<li data-thread-item="' + key + '"><div role="button" data-sidebar-row="' + key + '" ' +
  'data-testid="sidebar-row-outline" data-sidebar-parent="' + parent + '" aria-label="' + title + ', ' + state + ', Game">' +
  '<div><span dir="ltr">' + title + '</span></div><div><span>Provider</span></div></div></li>';
const header = '<div data-slot="sidebar-group"><div><div><input type="search" role="combobox"></div><button>Search</button></div></div>';
const rows = heading('Game Developer', 'active:studio') + row('env1:plan', 'Planejamento', 'group:active:studio', 'Working') +
  row('env2:art', 'Arte', 'group:active:studio', 'Input') + heading('Marketing', 'active:brand') +
  row('env1:brand', 'Divulgação', 'group:active:brand', 'Done') +
  heading('Game Developer', 'settled:studio') + row('env2:past', 'Fase antiga', 'group:settled:studio', 'Done') +
  row('env1:loose', 'Avulsa', 'shelf:working', 'Working');
const html = '<aside data-slot="sidebar-inner">' + header + '<div data-slot="sidebar-content"><ul>' + rows + '</ul></div></aside>';

async function fixture(t, profiles = [studio]) {
  const dom = createDom("/env1/plan", html);
  const win = dom.window;
  const doc = win.document;
  const storage = createFakeChromeStorage();
  const store = createCaptainStore(storage.area, storage.onChanged);
  await store.save(profiles);
  let demo = false;
  const create = () => createCaptains({ win, doc, store, demo: () => demo });
  const ctrl = create();
  const initial = doc.querySelector("aside").innerHTML;
  await ctrl.start();
  const get = (s) => doc.querySelector(s);
  const press = async (name) => {
    const btn = Array.from(doc.querySelectorAll("button")).find((el) => el.getAttribute("aria-label") === name || el.textContent === name);
    assert.ok(btn, name);
    btn.click();
    await settle();
  };
  t.after(() => { ctrl.stop(); win.close(); });
  return { create, ctrl, get, store, doc, win, press, initial, setDemo(on) { demo = on; ctrl.sync(); } };
}

test("captain shelf uses existing profiles once per group, keeps native threads and separates chat from roster", async (t) => {
  const { get, press, doc, ctrl, initial } = await fixture(t);
  assert.equal(doc.querySelectorAll(".lipp-s-tile").length, 1);
  assert.equal(get(".lipp-s-open").getAttribute("aria-current"), "page");
  assert.equal(get(".lipp-s-badge").textContent, "3");
  assert.equal(get(".lipp-s-tile").dataset.status, "attention");
  assert.equal(get("[data-lipp-portrait]"), null);
  assert.equal(doc.querySelectorAll("[data-lipp-inline]").length, 4);
  assert.equal(get('[data-sidebar-row="env1:loose"]').hasAttribute("data-lipp-inline"), false);
  assert.equal(get('[data-slot="sidebar-content"]').firstElementChild, get(".lipp-s-shelf"));
  const main = get('[data-sidebar-row="env1:plan"]');
  let opened = 0;
  main.onclick = () => opened++;
  get(".lipp-s-open").click();
  assert.equal(opened, 1);
  get(".lipp-s-badge").click();
  assert.match(get("dialog").textContent, /Fase antiga/);
  assert.equal(opened, 1);
  await press("Fechar");
  ctrl.stop();
  assert.equal(get("aside").innerHTML, initial);
});

test("grouped conversations stay compact when T3 omits dir for numeric and emoji titles", async (t) => {
  const { get, ctrl, doc, press } = await fixture(t);
  for (const [key, title] of [["env2:art", "2.0"], ["env1:brand", "1.7.1"], ["env2:past", "🚀"]]) {
    const item = get('[data-sidebar-row="' + key + '"]');
    const label = item.querySelector("span[dir]");
    label.removeAttribute("dir");
    label.textContent = title;
    item.setAttribute("aria-label", title + ", Done, Game");
  }
  ctrl.sync();
  assert.equal(doc.querySelectorAll("[data-lipp-inline]").length, 4);
  assert.equal(get('[data-sidebar-row="env1:loose"]').hasAttribute("data-lipp-inline"), false);
  await press("Usar visão original");
  assert.equal(get("[data-lipp-inline]"), null);
  await press("Mostrar capitães");
  assert.equal(doc.querySelectorAll("[data-lipp-inline]").length, 4);
});

test("switching to Original survives restart without changing the captain profile or native handlers", async (t) => {
  const { get, press, create, ctrl, store } = await fixture(t);
  const before = await store.load();
  const native = get('[data-sidebar-row="env1:plan"]');
  await press("Usar visão original");
  assert.equal(get(".lipp-s-shelf,.lipp-s-links,[data-lipp-section],[data-lipp-inline]"), null);
  assert.ok(get("[data-lipp-portrait]"));
  assert.equal(await store.view.load(), "original");
  assert.equal(get('[data-sidebar-row="env1:plan"]'), native);
  ctrl.stop();
  const next = create();
  await next.start();
  try {
    assert.equal(get(".lipp-s-shelf"), null);
    await press("Mostrar capitães");
    assert.ok(get(".lipp-s-shelf"));
    assert.equal(await store.view.load(), "captains");
    assert.deepEqual(await store.load(), before);
  } finally { next.stop(); }
  assert.equal(EXPORTED_KEYS.includes(STORAGE_KEYS.captainView), false);
});

test("search, screenshot mode and remounts do not steal native rows or leave duplicate controls", async (t) => {
  const { get, doc, win, ctrl, setDemo } = await fixture(t, [studio, brand]);
  const search = get('input[type="search"]');
  search.value = "test";
  search.dispatchEvent(new win.Event("input"));
  assert.ok(get(".lipp-s-shelf").hidden);
  search.value = "";
  search.dispatchEvent(new win.Event("input"));
  assert.equal(get(".lipp-s-shelf").hidden, false);
  const first = get(".lipp-s-open");
  const changes = new win.MutationObserver(() => {});
  changes.observe(get("aside"), { subtree: true, attributes: true, childList: true });
  ctrl.sync();
  ctrl.sync();
  assert.equal(changes.takeRecords().length, 0);
  changes.disconnect();
  assert.equal(get(".lipp-s-open"), first);
  setDemo(true);
  assert.equal(get(".lipp-s-switch,.lipp-s-links,.lipp-s-shelf,[data-lipp-inline]"), null);
  setDemo(false);
  get("aside").outerHTML = html;
  ctrl.sync();
  assert.equal(doc.querySelectorAll(".lipp-s-tile").length, 2);
  assert.equal(doc.querySelectorAll(".lipp-s-links,.lipp-s-switch").length, 2);
});

test("requests and failures leave the running list and update in place, with no settled threads", async (t) => {
  const { get, press, ctrl } = await fixture(t);
  assert.doesNotMatch(get(".lipp-s-links").textContent, /Entrada|Agenda/);
  assert.equal(get('.lipp-s-links [aria-label="Precisa de você"] small').textContent, "1");
  assert.equal(get('.lipp-s-links [aria-label="Em atividade"] small').textContent, "2");
  await press("Em atividade");
  assert.match(get("dialog").textContent, /Avulsa/);
  assert.doesNotMatch(get("dialog").textContent, /Arte|Fase antiga|Divulgação/);
  await press("Fechar");
  await press("Precisa de você");
  assert.match(get("dialog").textContent, /Perguntas1Arte/);
  assert.doesNotMatch(get("dialog").textContent, /Avulsa|Fase antiga|Planejamento/);
  const busy = get('[data-sidebar-row="env1:loose"]');
  busy.setAttribute("aria-label", "Avulsa, Approval, Tools");
  busy.setAttribute("aria-busy", "true");
  get('[data-sidebar-row="env2:past"]').setAttribute("aria-label", "Fase antiga, Input, Game");
  get('[data-sidebar-row="env1:plan"]').setAttribute("aria-label", "Planejamento, Failed, Game");
  ctrl.sync();
  assert.match(get("dialog").textContent, /Aprovações1Avulsa/);
  assert.match(get("dialog").textContent, /Falhas e limites1Planejamento/);
  assert.doesNotMatch(get("dialog").textContent, /Fase antiga/);
  assert.equal(get('.lipp-s-links [aria-label="Precisa de você"] small').textContent, "3");
  assert.equal(get('.lipp-s-links [aria-label="Em atividade"] small').textContent, "");
  let opened = false;
  busy.onclick = () => { opened = true; };
  get(".lipp-w-thread").click();
  assert.ok(opened);
  assert.equal(get("dialog"), null);
});

test("deliveries connect to chats, stay local across reloads and leave the review queue on completion", async (t) => {
  const { win, get, press, ctrl, create, store } = await fixture(t);
  const member = get('[data-sidebar-row="env2:art"]');
  member.dispatchEvent(new win.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  await press("Acompanhar entrega");
  assert.equal(get('select[aria-label="Conversa"]').value, "env2:art");
  assert.equal(get("form input[list]").value, "Game");
  get('[aria-label="Área"]').value = "game";
  get('[aria-label="Etapa"]').value = "review";
  get("form input[maxlength='140']").value = "Demo 1";
  get("form textarea").value = "Salvar no checkpoint";
  await press("Criar entrega");
  assert.equal(get('.lipp-s-links [aria-label="Precisa de você"] small').textContent, "2");
  assert.equal(get('.lipp-s-links [aria-label="Entregas"] small').textContent, "1");
  assert.equal(EXPORTED_KEYS.includes(STORAGE_KEYS.deliveries), false);
  assert.doesNotMatch(JSON.stringify(await store.deliveries.load()), /Arte|Planejamento/);
  ctrl.stop();
  const next = create();
  await next.start();
  try {
    await press("Precisa de você");
    assert.match(get("dialog").textContent, /Salvar no checkpoint/);
    let opened = false;
    member.onclick = () => { opened = true; };
    await press("Abrir conversa de Demo 1");
    assert.ok(opened);
    await press("Precisa de você");
    const stage = get('[aria-label="Etapa de Demo 1"]');
    stage.value = "done";
    stage.dispatchEvent(new win.Event("change"));
    await settle();
    assert.equal(get(".lipp-w-item"), null);
    assert.equal(get('.lipp-s-links [aria-label="Precisa de você"] small').textContent, "1");
    await press("Fechar");
    await press("Entregas");
    await press("Concluídas");
    await press("Editar Demo 1");
    await press("Excluir");
    await press("Confirmar exclusão");
    assert.deepEqual(await store.deliveries.load(), []);
    assert.ok(member.isConnected);
  } finally { next.stop(); }
});

test("project filters, private drafts and concurrent edits on the delivery board", async (t) => {
  const { get, doc, win, press, store, setDemo } = await fixture(t);
  const repos = Array.from({ length: 5 }, (_, i) => ({
    id: "lib" + i, area: "oss", project: "Repo " + i, title: "Release " + i, stage: "doing",
  }));
  const product = { id: "signup", area: "product", project: "Web", title: "Cadastro", stage: "next" };
  await store.deliveries.save([...repos, product]);
  await press("Entregas");
  await press("Open source");
  assert.equal(doc.querySelectorAll(".lipp-w-item").length, 5);
  const projects = get('[aria-label="Filtrar por projeto"]');
  projects.value = "Repo 3";
  projects.dispatchEvent(new win.Event("change"));
  assert.equal(doc.querySelectorAll(".lipp-w-item").length, 1);
  await press("Editar Release 3");
  get("textarea").value = "unfinished";
  repos[3].title = "Edited elsewhere";
  await store.deliveries.save([...repos, product]);
  await press("Salvar");
  assert.equal(get("textarea").value, "unfinished");
  assert.match(get('[role="status"]').textContent, /outra janela/);
  assert.equal((await store.deliveries.load())[3].title, "Edited elsewhere");
  await press("Cancelar");
  await press("Produto");
  await press("Editar Cadastro");
  get("textarea").value = "Aprovado pelo time";
  await press("Salvar");
  assert.equal((await store.deliveries.load()).at(-1).criteria, "Aprovado pelo time");
  setDemo(true);
  assert.equal(get(".lipp-work,.lipp-s-links"), null);
});

test("delivery storage accepts only known stages and safe thread keys", () => {
  const base = { id: "v1", project: "SDK", area: "oss", title: "  v1  ", stage: "next" };
  assert.deepEqual(normalizeDeliveries([null, { ...base, area: "constructor" }, { ...base, stage: "bad" }]), []);
  assert.deepEqual(normalizeDeliveries([{ ...base, key: "abc:..", transcript: "ignored" }]), [
    { ...base, title: "v1", criteria: "", key: "" },
  ]);
});

test("plus only offers unassigned groups, aliases stay local, and profile edits keep the grid order", async (t) => {
  const { get, doc, press, store } = await fixture(t);
  await press("Definir capitão");
  assert.doesNotMatch(get("dialog").textContent, /Planejamento/);
  await press("Divulgação");
  await press("Fechar");
  assert.equal(doc.querySelectorAll(".lipp-s-tile").length, 2);
  get(".lipp-s-badge").click();
  await press("Perfil");
  assert.equal(doc.querySelectorAll(".lipp-c-options button").length, FACES.length + COLORS.length);
  get(".lipp-c-panel input").value = "Games";
  await press("Gema");
  await press("Salvar perfil");
  assert.equal(get(".lipp-s-name").textContent, "Games");
  assert.equal(get("[data-lipp-section]").textContent, "Game Developer");
  const [first] = await store.load();
  assert.equal(first.notes, "keep");
  assert.equal(first.face, 23);
  assert.equal(first.key, studio.key);
});

test("all 24 bundled sprites have 14 by 13 pixels and eyes", () => {
  assert.equal(SPRITES.length, 24);
  assert.equal(SPRITES.length, FACES.length);
  for (const rows of SPRITES) {
    assert.equal(rows.length, 13);
    assert.ok(rows.every((r) => /^[.o#]{14}$/.test(r)));
    assert.ok(rows.join("").includes("o"));
  }
});

test("all 24 detailed portraits use the same art with motion on or off", (t) => {
  const { window } = createDom("/env1/plan", "");
  t.after(() => window.close());
  assert.equal(PORTRAITS.length, FACES.length);
  PORTRAITS.forEach(({ parts }, face) => {
    const captain = { ...studio, face };
    const still = captainPortrait(window.document, captain);
    const hover = captainPortrait(window.document, captain, { animate: true });
    assert.equal(hover.querySelector("svg").getAttribute("viewBox"), "0 0 56 52");
    assert.ok(parts.some((p) => p.kind), FACES[face]);
    assert.equal(hover.querySelectorAll(".lipp-c-eyes").length, 1);
    assert.equal(still.querySelector("g[class]"), null);
    const paths = (root) => [...root.querySelectorAll("path")].map((path) => path.getAttribute("d"));
    assert.deepEqual(paths(hover), paths(still), FACES[face]);
  });
});

test("the shelf keeps hover targets on sync and remembers static mode", async (t) => {
  const { doc, get, store, ctrl, create, press } = await fixture(t, [
    { ...studio, face: 0 }, { ...brand, face: 6 },
  ]);
  const before = await store.load();
  const [octopus, coffee] = doc.querySelectorAll(".lipp-s-art");
  assert.equal(octopus.querySelectorAll(".lipp-c-swing").length, 5);
  assert.equal(coffee.querySelectorAll(".lipp-c-steam").length, 3);
  const eyes = coffee.querySelector(".lipp-c-eyes");
  assert.ok(eyes);
  get('[data-sidebar-row="env1:brand"]').setAttribute("aria-busy", "true");
  ctrl.sync();
  assert.equal(coffee.querySelector(".lipp-c-eyes"), eyes);
  await press("Gerenciar capitães");
  const check = get('.lipp-c-motion input');
  assert.equal(check.checked, true);
  check.click();
  await settle();
  assert.equal(await store.motion.load(), false);
  assert.equal(get(".lipp-c-eyes,.lipp-c-swing,.lipp-c-steam"), null);
  assert.equal(doc.querySelectorAll(".lipp-s-art svg").length, 2);
  ctrl.stop();
  const next = create();
  await next.start();
  try {
    assert.equal(get(".lipp-c-eyes"), null);
    await store.motion.save(true);
    await settle();
    assert.equal(doc.querySelectorAll(".lipp-s-art .lipp-c-eyes").length, 2);
    await press("Usar visão original");
    assert.equal(get(".lipp-c-eyes"), null);
    assert.deepEqual(await store.load(), before);
    assert.equal(EXPORTED_KEYS.includes(STORAGE_KEYS.captainMotion), false);
  } finally { next.stop(); }
});
