import assert from "node:assert/strict";
import { test } from "node:test";
import { createDom, createFakeChromeStorage, createApp, settle, T3_COMPOSER_HTML } from "./helpers.js";
import { captainStatus, createCaptainStore, normalizeCaptains, readGroups } from "../src/captainModel.js";
import { captainBrief } from "../src/captainBrief.js";
import { EXPORTED_KEYS, SYNCED_KEYS } from "../src/backup.js";
import { STORAGE_KEYS } from "../src/config.js";
import { createCaptains } from "../src/captains.js";

const captain = { id: "g1", key: "env1:one", name: "Art", face: 0, color: 0 };
const header = (section, group) => '<li><button aria-expanded="true" data-sidebar-row="group:' + section + ':' + group +
  '"><svg><path/></svg><span dir="ltr">Art</span><span>2</span></button></li>';
const row = (key, parent, title, status) => '<li data-thread-item="' + key + '"><div role="button" data-sidebar-row="' + key +
  '" data-sidebar-parent="' + parent + '" aria-label="' + title + ', ' + status + ', Game"><span dir="ltr">' +
  title + '</span></div></li>';
const html = '<div data-slot="sidebar-inner"><ul>' +
  header("active","g1") + row("env1:one", "group:active:g1", "Plan", "Working") +
  row("env2:one", "group:active:g1", "Assets", "Approval") +
  header("settled","g1") + row("env1:two", "group:settled:g1", "Retired", "Done") +
  header("active","g2") + row("env1:three", "group:active:g2", "Other", "Failed") +
  row("env1:four", "shelf:working", "Loose", "Working") + '</ul></div>' + T3_COMPOSER_HTML;

async function fixture(t, { saved = [], desktop = false } = {}) {
  const dom = createDom("/env2/one", html);
  const win = dom.window;
  if (desktop) dom.reconfigure({ url: "t3code://app/#/env2/one" });
  const doc = win.document;
  const storage = createFakeChromeStorage();
  const store = createCaptainStore(storage.area, storage.onChanged);
  await store.save(saved);
  const ctrl = createCaptains({ win, doc, store, demo: () => false });
  await ctrl.start();
  t.after(() => { ctrl.stop(); win.close(); });
  const get = (key) => doc.querySelector('[data-sidebar-row="' + key + '"]');
  const right = (key, shiftKey = false) => get(key).dispatchEvent(new win.MouseEvent("contextmenu",
    { bubbles: true, cancelable: true, button: 2, shiftKey }));
  const press = async (label) => {
    const btn = Array.from(doc.querySelectorAll(".lipp-c-menu button, .lipp-c-panel button")).find((b) => b.textContent === label);
    assert.ok(btn, label);
    btn.click();
    await settle();
  };
  return { store, doc, ctrl, win, right, get, press };
}

test("group membership uses IDs across sections and environments, ignoring similar names and motion clones", async (t) => {
  const { doc, get } = await fixture(t);
  const clone = get("env1:four").parentElement.cloneNode(true);
  clone.setAttribute("inert", "");
  clone.querySelector("div").dataset.sidebarParent = "group:active:g1";
  doc.querySelector("ul").append(clone);
  const { groups } = readGroups(doc);
  assert.deepEqual([...groups.get("g1").members.keys()], ["env1:one", "env2:one", "env1:two"]);
  assert.equal(captainStatus(groups.get("g1")), "attention");
  assert.equal(captainStatus(groups.get("g2")), "failed");
});

test("appointing a captain preserves all rows, saves one link, and can be reversed", async (t) => {
  const { doc, get, press, right, store, ctrl } = await fixture(t);
  const before = doc.querySelector("ul").outerHTML;
  assert.equal(right("env1:four"), true);
  assert.equal(right("env1:one"), false);
  await press("Definir como capitão");
  assert.equal((await store.load())[0].key, "env1:one");
  assert.equal(doc.querySelectorAll("[data-lipp-portrait]").length, 2);
  assert.match(doc.querySelector("dialog").textContent, /Guardadas.*Retired/);
  assert.doesNotMatch(doc.querySelector("dialog").textContent, /Other/);
  assert.equal(get("group:active:g2").hasAttribute("data-lipp-lead"), false);
  await press("Perfil");
  doc.querySelectorAll("dialog textarea")[1].value = "Private note";
  doc.querySelector('[aria-label="Gato"]').click();
  await press("Salvar perfil");
  assert.equal((await store.load())[0].notes, "Private note");
  assert.equal((await store.load())[0].face, 3);
  await press("Perfil");
  await press("Remover capitão");
  await press("Remover capitão");
  ctrl.sync();
  assert.deepEqual(await store.load(), []);
  assert.equal(doc.querySelector("ul").outerHTML, before);
});

test("native context menu stays reachable via Shift and via the secondary menu entry", async (t) => {
  const { get, press, right } = await fixture(t);
  let count = 0;
  get(captain.key).oncontextmenu = () => { count++; };
  right(captain.key, true);
  assert.equal(count, 1);
  right(captain.key);
  assert.equal(count, 1);
  await press("Mais ações do T3");
  assert.equal(count, 2);
});

test("heading opens the main chat, disclosure and Space still toggle, unassigned groups stay native", async (t) => {
  const { win, get, ctrl } = await fixture(t, { saved: [captain] });
  let toggles = 0;
  let opens = 0;
  const root = get("group:active:g1");
  root.onclick = () => toggles++;
  get("group:active:g2").onclick = () => toggles++;
  get(captain.key).onclick = () => opens++;
  root.querySelector("span[dir]").click();
  root.querySelector("[data-lipp-portrait]").click();
  assert.equal(opens, 2);
  assert.equal(toggles, 0);
  root.querySelector("path").dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
  root.dispatchEvent(new win.KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
  get("group:active:g2").click();
  assert.equal(toggles, 3);
  get(captain.key).dataset.sidebarParent = "group:active:g2";
  ctrl.sync();
  root.click();
  assert.equal(toggles, 4);
  assert.equal(opens, 2);
});

for (const desktop of [false, true]) {
  test("opens an unmounted captain in a collapsed group, desktop=" + desktop, async (t) => {
    const { get, win, doc, ctrl } = await fixture(t, { saved: [captain], desktop });
    const root = get("group:active:g1");
    root.setAttribute("aria-expanded", "false");
    root.__reactFiber$fixture = { memoizedProps: { outline: { id: root.dataset.sidebarRow, members: [
      { id: "one", environmentId: "env1", title: "From outline" },
    ] } } };
    get(captain.key).parentElement.remove();
    ctrl.sync();
    assert.equal(readGroups(doc).groups.get("g1").members.get(captain.key).title, "From outline");
    root.click();
    assert.equal(desktop ? win.location.hash : win.location.pathname, desktop ? "#/env1/one" : "/env1/one");
    assert.equal(root.getAttribute("aria-expanded"), "false");
  });
}

test("commander messages only copy after user action, preserving drafts and group boundaries", async (t) => {
  const { win, doc, press, right } = await fixture(t, { saved: [captain] });
  const copied = [];
  win.navigator.clipboard = { writeText: async (s) => copied.push(s) };
  right("group:active:g1");
  await press("Gerenciar capitão");
  await press("Pedir resumo");
  assert.equal(copied.length, 0);
  const preview = doc.querySelector("textarea[readonly]").value;
  await press("Copiar e abrir chat");
  assert.deepEqual(copied, [preview]);
  assert.match(preview, /t3_thread_list.*t3_thread_read/);
  assert.match(preview, /settled/);
  assert.doesNotMatch(preview, /Other|Retired|Assets/);
  assert.equal(doc.querySelector('[contenteditable="true"]').textContent, "hello");
});

test("replacement requires confirmation and does not transfer the old profile", async (t) => {
  const { right, press, store } = await fixture(t, { saved: [{ ...captain, notes: "old" }] });
  right("env2:one");
  await press("Trocar capitão por este chat");
  assert.equal((await store.load())[0].key, captain.key);
  await press("Trocar capitão");
  const [next] = await store.load();
  assert.equal(next.notes, "");
  assert.equal(next.key, "env2:one");
});

test("when the clipboard is unavailable the user can copy the text without switching chats", async (t) => {
  const { doc, win, press, right } = await fixture(t, { saved: [captain] });
  right(captain.key);
  await press("Gerenciar capitão");
  await press("Ativar capitão");
  await press("Copiar e abrir chat");
  assert.ok(doc.querySelector("dialog details").open);
  assert.match(doc.querySelector("dialog textarea").value, /Assuma a coordenação/);
  assert.equal(win.location.pathname, "/env2/one");
});

test("moving a captain to another group cannot silently erase its old notes", async (t) => {
  const { get, right, press, store, doc } = await fixture(t, { saved: [{ ...captain, notes: "keep" }] });
  get(captain.key).dataset.sidebarParent = "group:active:g2";
  right(captain.key);
  await press("Definir como capitão");
  assert.match(doc.querySelector("dialog").textContent, /outro grupo/);
  const [original] = await store.load();
  assert.equal(original.notes, "keep");
  assert.equal(original.id, "g1");
});

test("captains are local to this device and malformed keys do not create navigation links", () => {
  assert.ok(!EXPORTED_KEYS.includes(STORAGE_KEYS.captains));
  assert.ok(!SYNCED_KEYS.includes(STORAGE_KEYS.captains));
  assert.deepEqual(normalizeCaptains([null, {}, ...["folder:/abc", "draft:abc", "abc:..", "a:b#c"].map((key) => ({ ...captain, key }))]), []);
  assert.equal(normalizeCaptains([captain, { ...captain, key: "env1:x:y" }]).length, 1);
});

test("delegation, cross-captain handoff and scheduling have separate explicit scopes", () => {
  const other = { ...captain, id: "g2", key: "env2:two" };
  const context = { captains: [captain, other], group: { members: new Map([["env2:one", { key: "env2:one" }]]) } };
  const build = (command, to, opts) => captainBrief(captain, { command, task: "Testar", to, ...opts }, context);
  assert.throws(() => build("dispatch", other.key));
  assert.throws(() => build("handoff", "env2:one"));
  assert.match(build("dispatch", "env2:one"), /"groupId":"g1","environmentId":"env2"/);
  assert.match(build("handoff", other.key), /"groupId":"g2","environmentId":"env2"/);
  assert.throws(() => build("routine", null, { frequency: "daily", time: "26:99" }));
  for (const frequency of ["daily", "weekdays", "interval", "webhook"]) {
    const prompt = build("routine", null, { frequency, time: "10:35" });
    assert.match(prompt, /bindToCurrentThread=true/);
    const payload = JSON.parse(prompt.split("\n").at(-1));
    assert.equal(payload.schedule.type, ["daily", "weekdays"].includes(frequency) ? "fixed_time" : frequency);
    assert.match(payload.prompt, /Testar/);
  }
  assert.match(build("pause"), /enabled=false/);
});

test("app handles T3 remounts and removes all decorations and menu listeners in screenshot mode and on stop", async (t) => {
  const dom = createDom("/env1/one", html);
  const storage = createFakeChromeStorage();
  const store = createCaptainStore(storage.area, storage.onChanged);
  await store.save([captain]);
  const { app } = createApp(dom, storage, { captainStore: store });
  t.after(() => dom.window.close());
  await app.start();
  const doc = dom.window.document;
  doc.querySelector("ul").outerHTML = doc.querySelector("ul").outerHTML;
  app.watcher.flush();
  assert.equal(doc.querySelectorAll("[data-lipp-portrait]").length, 2);
  app.actions.openCaptains();
  assert.ok(doc.querySelector("dialog"));
  await app.actions.setDemo(true);
  app.watcher.flush();
  assert.equal(doc.querySelector("[data-lipp-portrait],dialog"), null);
  await app.actions.setDemo(false);
  app.watcher.flush();
  assert.equal(doc.querySelectorAll("[data-lipp-portrait]").length, 2);
  app.stop();
  assert.equal(doc.querySelector("[data-lipp-portrait],[data-lipp-lead]"), null);
  assert.equal(storage.onChanged.listenerCount(), 0);
});
