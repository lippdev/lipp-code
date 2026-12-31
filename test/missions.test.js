import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createMissionDesk } from "../tools/teams/mission.mjs";
import { t3Adapter } from "../tools/teams/t3.mjs";
import { serveTeams } from "../tools/teams/host.mjs";

const projects = [{ id: "one", title: "Lunar", lane: "repo1" }, { id: "two", title: "Solar", lane: "repo2" }, { id: "copy", title: "Lunar 2", lane: "repo1" }];
const member = (id, permission) => ({ id, name: id, projects: projects.map((p) => ({ id: p.id, permission, responsibility: "Role for " + p.title })) });
const team = [member("atlas", "coordinate"), member("dev", "coordinate"), member("qa", "respond"), member("solo", "direct")];
const task = { owner: "atlas", requestId: "batch", projectIds: ["one", "two"], team, subject: "Compare logs", limit: 5 };
const done = (call, reply, requests = []) => ({
  status: "completed", threadId: call.threadId || `${call.projectId}-${call.bot.id}`, output: { reply, requests },
});
const tick = () => new Promise((resolve) => setImmediate(resolve));
const desk = (turn, options = {}) => createMissionDesk({ projects, adapter: { turn }, ...options });

test("two concurrent conversations keep per-project histories, return messages to the right sender and respect permissions", async () => {
  const calls = [], gates = [];
  const d = desk(async (c) => {
    calls.push(c);
    if (!c.threadId && c.bot.id === "atlas") {
      await new Promise((resolve) => gates.push(resolve));
      return done(c, "Consulting", [{ recipient: "qa", message: "Run tests" }, { recipient: "solo", message: "Blocked" }]);
    }
    return done(c, "Reply " + c.projectId);
  });
  d.remember({ projectId: "one", text: "ONLY LUNAR" });
  d.remember({ projectId: "one", botId: "qa", text: "QA ONLY" });
  assert.deepEqual(d.enqueue(task), d.enqueue(task));
  await tick();
  assert.equal(calls.length, 2);
  assert.equal(calls.every((c) => c.structured), true);
  assert.match(calls[0].prompt, /ONLY LUNAR/);
  assert.doesNotMatch(calls[0].prompt, /QA ONLY|solo/);
  gates.forEach((g) => g());
  await tick();
  for (const p of task.projectIds) {
    const group = calls.filter((c) => c.projectId === p);
    assert.deepEqual(group.map((c) => c.bot.id), ["atlas", "qa", "atlas"]);
    assert.equal(group[2].threadId, p + "-atlas");
    assert.match(group[2].prompt, new RegExp("Reply " + p));
    assert.doesNotMatch(group[2].prompt, /QA ONLY/);
    assert.equal(group[1].prompt.includes("QA ONLY"), p === "one");
    assert.equal(group[1].prompt.includes("ONLY LUNAR"), p === "one");
  }
  assert.equal(d.snapshot().sessions.length, 4);
  assert.ok(d.snapshot().jobs.every((job) => job.status === "done" && job.turns === 3 && job.note.includes("bloqueado")));
  d.reset({ projectId: "one", botId: "atlas" });
  assert.equal(d.snapshot().sessions.length, 3);
});

test("a bounded delegation tree cannot call its ancestors or spend reserved reply turns", async () => {
  const calls = [];
  const d = desk(async (c) => {
    calls.push(c.bot.id);
    return done(c, "Ok", ["atlas", "dev", "qa", "qa"].map((recipient) => ({ recipient, message: "Investigate" })));
  });
  d.enqueue({ ...task, projectIds: ["two"] });
  await tick();
  assert.deepEqual(calls, ["atlas", "dev", "qa", "dev", "atlas"]);
  assert.equal(d.snapshot().jobs[0].turns, 5);
});

test("one bot runs at most three projects at once and a failure frees its slot without crossing projects", async () => {
  const list = ["a", "b", "c", "d", "e"].map((id) => ({ id, title: id }));
  const started = [], gates = new Map();
  const d = createMissionDesk({
    projects: list,
    adapter: { async turn(c) {
      started.push(c.projectId);
      await new Promise((resolve) => gates.set(c.projectId, resolve));
      if (c.projectId === "b") throw Error("Failure in b");
      return done(c, "Success " + c.projectId);
    } },
  });
  d.enqueue({ ...task, projectIds: list.map((p) => p.id), team: [{ ...team[0], projects: list }] });
  await tick();
  assert.deepEqual(started, ["a", "b", "c"]);
  gates.get("b")();
  await tick();
  assert.deepEqual(started, ["a", "b", "c", "d"]);
  const jobs = () => new Map(d.snapshot().jobs.map((j) => [j.projectId, j]));
  assert.equal(jobs().get("b").status, "failed");
  assert.equal(jobs().get("e").status, "queued");
  gates.get("a")();
  await tick();
  assert.deepEqual(started, ["a", "b", "c", "d", "e"]);
  for (const id of ["e", "c", "d"]) gates.get(id)();
  await tick();
  for (const id of ["a", "c", "d", "e"]) {
    assert.equal(jobs().get(id).result, "Success " + id);
    assert.equal(jobs().get(id).status, "done");
  }
  assert.equal(d.snapshot().sessions.length, 4);
});

test("explicit review exchanges real reply text and only between authorized members", async () => {
  const calls = [];
  const d = desk(async (c) => {
    calls.push(c);
    return { threadId: c.threadId || c.bot.id, reply: ["Delivery", "Found an issue", "Final report"][calls.length - 1], status: "completed" };
  });
  for (const reviewer of ["solo", "atlas", "absent"]) assert.throws(() => d.enqueue({ ...task, reviewer }), /autorizada/);
  assert.throws(() => d.enqueue({ ...task, team: [team[0], { ...team[2], projects: [team[2].projects[0]] }], reviewer: "qa" }), /autorizada/);
  assert.equal(d.snapshot().jobs.length, 0);
  d.enqueue({ ...task, reviewer: "qa", projectIds: ["one"] });
  await tick();
  assert.deepEqual(calls.map((c) => c.bot.id), ["atlas", "qa", "atlas"]);
  assert.match(calls[1].prompt, /Delivery/);
  assert.match(calls[2].prompt, /Found an issue/);
  assert.equal(d.snapshot().jobs[0].result, "Final report");
});

test("serialize a repository, order queued items by priority and stop on the current turn", async () => {
  const calls = [], release = [];
  const d = desk(async (c) => {
    calls.push(c);
    await new Promise((resolve) => release.push(resolve));
    return done(c, "OK", [{ recipient: "qa", message: "Verify" }]);
  });
  const [first] = d.enqueue({ ...task, projectIds: ["one"] });
  await tick();
  d.enqueue({ ...task, requestId: "later", projectIds: ["copy"] });
  d.enqueue({ ...task, requestId: "urgent", projectIds: ["one"], priority: "high" });
  await tick();
  assert.equal(calls.length, 1);
  d.cancel(first);
  release.shift()();
  await tick();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].projectId, "one");
  assert.equal(d.snapshot().jobs.at(-1).status, "cancelled");
  for (const job of d.snapshot().jobs.slice(0, 2)) d.cancel(job.id);
  release.shift()();
  await tick();
  assert.ok(d.snapshot().jobs.every((j) => j.status === "cancelled"));
});

test("pending questions pause handoffs and a restart never silently replays a mission", async () => {
  let restored;
  const d = desk(async (c) => ({ status: "waiting", threadId: c.projectId }), { save: (s) => { restored = structuredClone(s); } });
  d.enqueue(task);
  const restarted = desk(() => assert.fail(), { restored });
  assert.ok(restarted.snapshot().jobs.every((j) => j.status === "interrupted"));
  await tick();
  assert.ok(d.snapshot().jobs.every((j) => j.status === "waiting"));
  assert.throws(() => d.enqueue({ ...task, requestId: "other", projectIds: ["missing"] }), /indisponível/);
  assert.throws(() => d.enqueue({ ...task, requestId: "other", owner: "missing" }), /vinculado/);
});

test("CLI keeps text on stdin, isolates worktrees, checks thread ownership and refuses pending questions", async () => {
  const calls = [];
  const adapter = t3Adapter(async (args, stdin) => {
    calls.push([args, stdin]);
    if (args[1] === "show") return { thread: { threadId: args[2], projectId: "one", pendingRequestCount: args[2] === "waiting" ? 1 : 0 } };
    return { threadId: "first", status: "completed" };
  });
  const input = { projectId: "one", prompt: "untrusted & payload | $x", bot: { name: "A & echo %x%", model: "m", provider: "p" }, worktree: true, structured: true };
  await adapter.turn(input);
  assert.equal(calls[0][1], input.prompt);
  assert.doesNotMatch(calls[0][0].join(" "), /[&%]|payload/);
  assert.match(calls[0][0].join(" "), /--worktree HEAD --provider p --model m --output-schema turn.json --wait --json/);
  await assert.rejects(adapter.turn({ ...input, threadId: "first", projectId: "two" }), /movida/);
  await assert.rejects(adapter.turn({ ...input, threadId: "waiting" }), /ocupada/);
  assert.equal(calls.length, 3);
  await adapter.turn({ ...input, threadId: "first" });
  assert.equal(calls.at(-1)[0][1], "send");
});

test("local companion refuses other origins, missing credentials, unregistered projects and arbitrary commands", async (t) => {
  const d = desk(async (c) => done(c, "OK"));
  const server = await serveTeams({ desk: d, token: "test-only", environmentId: "test" });
  t.after(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });
  const url = `http://127.0.0.1:${server.address().port}/team`;
  const post = (action, payload, headers) => fetch(url, {
    method: "POST", headers: { origin: "t3code://app", Authorization: "Bearer test-only", "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ action, payload }),
  });
  assert.equal((await post("launch", task, { origin: "https://example.org" })).status, 403);
  assert.equal((await post("status", {}, { Authorization: "" })).status, 403);
  assert.equal((await post("exec", {})).status, 400);
  assert.equal((await post("register", { environmentId: "other", threadId: "t", title: "Wrong server" })).status, 400);
  assert.deepEqual(await (await post("status", { ifRevision: d.revision })).json(), { unchanged: true });
  assert.equal((await post("launch", { ...task, projectIds: ["none"] })).status, 400);
  assert.equal((await post("launch", task)).status, 200);
  assert.equal((await (await post("status")).json()).jobs.length, 2);
});

test("new projects get their identity from the host, never the submitted project ID", async () => {
  let saved;
  const d = createMissionDesk({
    projects: [], adapter: { inspect: async (threadId) => ({ projectId: "mcp:" + threadId }) },
    saveProjects: (list) => { saved = list; },
  });
  const payload = { threadId: "work", title: "Example", projectId: "wrong" };
  await d.register(payload);
  assert.equal(saved[0].id, "mcp:work");
  assert.equal(d.snapshot().projects[0].id, "mcp:work");
  await assert.rejects(d.register(payload), /já está/);
});

test("history is cached, scoped to projects, redacted and tolerant of partial failures", async () => {
  let calls = 0;
  const adapter = t3Adapter(async args => {
    calls++;
    assert.deepEqual(args.slice(0, 3), ["thread", "list", "--project"]);
    if (args[3] === "two") throw Error("offline");
    return [{ projectId: args[3], threadId: "old-" + args[3], settled: true, messages: ["private"] },
      { projectId: "other", threadId: "elsewhere" }];
  });
  const d = createMissionDesk({ projects, adapter });
  const scan = d.history();
  assert.ok(scan.loading);
  assert.equal(scan, d.history(true));
  await tick();
  assert.equal(scan.loading, false);
  assert.equal(scan.complete, projects.length);
  assert.equal(scan.errors, 1);
  assert.equal(scan.rows.length, 2);
  assert.ok(scan.rows.every(r => r.settled && !r.messages && r.project));
  assert.equal(scan, d.history());
  assert.equal(calls, projects.length);
  assert.notEqual(scan, d.history(true));
});

test("first chat message starts one thread through stdin without waiting for the model", async () => {
  const calls = [];
  const adapter = t3Adapter(async (args, input) => {
    calls.push({ args, input });
    return { threadId: "abc" };
  });
  const d = createMissionDesk({ projects, adapter });
  const data = { projectId: "one", bot: team[0], prompt: "hello", requestId: "nonce" };
  await assert.rejects(d.chat({ ...data, projectId: "other" }));
  assert.deepEqual(await Promise.all([d.chat(data), d.chat(data)]), ["abc", "abc"]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args.slice(0, 4), ["thread", "start", "one", "-"]);
  assert.ok(!calls[0].args.includes("--wait"));
  assert.equal(calls[0].input, "hello");
});
