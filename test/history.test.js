import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHistory, serveHistory } from "../tools/history/host.mjs";
import { listThreads } from "../tools/history/t3.mjs";

const projects = ["one", "two", "three"].map(id => ({ id, title: id }));
const tick = () => new Promise(resolve => setImmediate(resolve));

test("local history rejects other origins, missing credentials and all bot actions", async t => {
  const server = await serveHistory({ projects: [], token: "test-only", environmentId: "test" });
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
  assert.equal((await post("history", {}, { origin: "https://example.org" })).status, 403);
  assert.equal((await post("history", {}, { Authorization: "" })).status, 403);
  for (const action of ["chat", "launch", "register", "links", "remember", "cancel", "reset", "exec"]) {
    assert.equal((await post(action, {})).status, 400);
  }
  assert.deepEqual((await (await post("history")).json()).rows, []);
});

test("history is cached, scoped to projects, redacted and tolerant of partial failures", async () => {
  let calls = 0;
  const history = createHistory(projects, id => listThreads(id, async projectId => {
    calls++;
    if (projectId === "two") throw Error("offline");
    return [{ projectId: projectId, threadId: "old-" + projectId, settled: true, messages: ["private"] },
      { projectId: "other", threadId: "elsewhere" }];
  }));
  const scan = history();
  assert.ok(scan.loading);
  assert.equal(scan, history(true));
  await tick();
  assert.equal(scan.loading, false);
  assert.equal(scan.complete, projects.length);
  assert.equal(scan.errors, 1);
  assert.equal(scan.rows.length, 2);
  assert.ok(scan.rows.every(r => r.settled && !r.messages && r.project));
  assert.equal(scan, history());
  assert.equal(calls, projects.length);
  assert.notEqual(scan, history(true));
});
