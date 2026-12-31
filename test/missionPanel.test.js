import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp, createDom, createFakeChromeStorage, settle, sidebarHtml } from "./helpers.js";
import { normalizeTeam } from "../src/botTeam.js";
import { STORAGE_KEYS } from "../src/config.js";
import { createMissionDesk } from "../tools/teams/mission.mjs";
import { createActivityStore } from "../src/activitySidebar.js";

const projects = [{ id: "mcp:one", title: "Aurora" }, { id: "two", title: "Vento" }];
const lead = { id: "chief", name: "Atlas", role: "Chief of Staff" };
const reviewer = { id: "qa", name: "Ana", manager: "chief", projects: projects.map((p) => ({ ...p, permission: "respond" })) };

async function setup(t, online = true) {
  const dom = createDom("/env1/a1", sidebarHtml());
  const storage = createFakeChromeStorage();
  const calls = [];
  const turns = [];
  const desk = createMissionDesk({ projects, adapter: {
    async turn(args) {
      turns.push(args);
      return { threadId: args.threadId || args.projectId + "-" + args.bot.id, reply: "Success for " + args.projectId, status: "completed" };
    },
  } });
  const teamRequest = async (action, payload) => {
    calls.push({ action, payload });
    if (!online) throw Error("serviço offline");
    if (action === "launch") desk.enqueue(payload);
    if (action === "remember") desk.remember(payload);
    if (action === "reset") desk.reset(payload);
    return structuredClone({ environmentId: "env1", ...desk.snapshot() });
  };
  await storage.area.set({ [STORAGE_KEYS.botTeam]: normalizeTeam([lead, reviewer]) });
  const { app } = createApp(dom, storage, { teamRequest });
  t.after(() => { app.stop(); dom.window.close(); });
  await app.start();
  app.watcher.flush();
  const get = (s) => dom.window.document.querySelector(s);
  const all = (s) => [...dom.window.document.querySelectorAll(s)];
  const click = async (name) => {
    const target = all("#lipp-bots button").find((el) => el.textContent === name && !el.hidden);
    assert.ok(target, "Button " + name);
    target.click();
    await settle();
  };
  const change = (el, value) => {
    el.value = value;
    el.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  };
  get(".lt-open").click();
  return { app, storage, calls, turns, get, all, click, change, desk };
}

test("assign a bot to two projects, select review and watch both scoped conversations", async (t) => {
  const a = await setup(t);
  await a.click("Projetos");
  assert.equal(a.all(".lm-project").length, 2);
  for (const field of a.all(".lm-project")) {
    field.querySelector("input").click();
    a.change(field.querySelector("select"), "coordinate");
    field.querySelector("textarea").value = "Lead";
  }
  await a.click("Salvar projetos");
  const saved = a.storage.area.data.get(STORAGE_KEYS.botTeam)[0].projects;
  assert.deepEqual(saved.map((p) => p.id), ["mcp:one", "two"]);
  await a.click("Missões");
  for (const c of a.all(".lm-picks input")) c.click();
  const review = a.all(".lt-form select").at(-1);
  a.change(review, "qa");
  a.get("textarea[name=mission]").value = "Review the changelog";
  await a.click("Iniciar em 2 projetos");
  assert.equal(a.turns.length, 6);
  assert.equal(a.calls.filter((c) => c.action === "launch").length, 1);
  await a.click("Atualizar");
  assert.equal(a.all(".lm-job").length, 2);
  assert.equal(a.all(".lm-event").length, 5);
  assert.match(a.get(".lt-detail").textContent, /Ana → Atlas/);
  assert.match(a.get(".lt-detail").textContent, /Concluída/);
  const messages = a.get(".lt-detail").textContent;
  a.all(".lm-job").at(-1).click();
  assert.notEqual(a.get(".lt-detail").textContent, messages);
  await a.click("Memória");
  a.get(".lt-detail textarea").value = "Only in Aurora";
  await a.click("Salvar memória compartilhada");
  assert.equal(a.desk.snapshot().memory["mcp:one"], "Only in Aurora");
  assert.equal(a.desk.snapshot().memory.two, undefined);
  assert.equal(a.desk.snapshot().sessions.length, 4);
});

test("an individual mission only forwards its own bot and project, without manual chat links", async (t) => {
  const a = await setup(t);
  await a.click("Projetos");
  for (const field of a.all(".lm-project")) {
    field.querySelector("input").click();
    a.change(field.querySelector("select"), "coordinate");
  }
  await a.click("Salvar projetos");
  await a.click("Missões");
  a.all(".lm-picks input")[0].click();
  a.change(a.all(".lt-form select")[1], "1");
  a.get("textarea[name=mission]").value = "Summarize one project";
  await a.click("Iniciar missão");
  const sent = a.calls.find((c) => c.action === "launch").payload;
  assert.deepEqual(sent.team.map((b) => b.id), ["chief"]);
  assert.deepEqual(sent.team[0].projects.map((p) => p.id), ["mcp:one"]);
  assert.ok(!Object.hasOwn(sent.team[0], "thread"));
  assert.equal(a.turns.length, 1);
});

test("offline state never submits or fabricates activity and preserves the original directory", async (t) => {
  const a = await setup(t, false);
  await a.click("Atividade");
  assert.match(a.get(".lt-detail").textContent, /serviço offline/);
  await a.click("Reconectar");
  assert.deepEqual(a.calls.map((c) => c.action), ["links", "status", "status"]);
  await a.click("Equipe");
  assert.equal(a.get(".lt-profile h3").textContent, "Atlas");
  assert.equal(a.turns.length, 0);
});

test("one avatar links multiple project conversations and keeps the most urgent state", async (t) => {
  const dom = createDom("/env1/a1", sidebarHtml());
  const storage = createFakeChromeStorage();
  await storage.area.set({ [STORAGE_KEYS.botTeam]: normalizeTeam([reviewer]) });
  const doc = dom.window.document;
  doc.querySelector('[data-sidebar-row="env1:a1"]').setAttribute("aria-label", "Fix login, Approval, API");
  const { app } = createApp(dom, storage, {
    activityStore: createActivityStore(storage.area, storage.onChanged),
    teamRequest: async () => ({ environmentId: "env1", sessions: [
      { projectId: "mcp:one", botId: "qa", threadId: "a1" },
      { projectId: "two", botId: "qa", threadId: "w1" },
      { projectId: "not-assigned", botId: "qa", threadId: "a2" },
    ] }),
  });
  t.after(() => { app.stop(); dom.window.close(); });
  await app.start();
  await settle();
  app.watcher.flush();
  assert.equal(doc.querySelectorAll('[data-person="qa"]').length, 1);
  assert.equal(doc.querySelector('[data-person="qa"]').dataset.state, "attention");
  assert.deepEqual(app.state.bots.filter((b) => b.titleLabel === "Ana").map((b) => b.key), ["env1:a1", "env1:w1"]);
});
