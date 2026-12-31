import assert from "node:assert/strict";
import { test } from "node:test";
import { groupRoutines, holdOrder, normalizeGroupRules, orderKeys, routineGroupOf, shortRoutineName, startsWithName } from "../src/routineGroups.js";
import { nextRunIn, routineBadge } from "../src/botSummary.js";
import { parseBotFeedText } from "../src/botFeed.js";

const routine = (key, label, projectId = null, projectTitle = "") => ({ key, label, projectId, projectTitle });
const ids = (entries) => entries.map((e) => [e.id, e.label, e.routines.map((r) => r.key)]);

test("group rules: trimmed, without blanks or case-insensitive duplicates; the default until the owner saves a list", () => {
  assert.deepEqual(normalizeGroupRules(["  Reports ", "", "reports", 4, "Life  List"]), ["Reports", "Life List"]);
  assert.deepEqual(normalizeGroupRules(undefined, ["Reports"]), ["Reports"]);
  assert.deepEqual(normalizeGroupRules([], ["Reports"]), [], "an emptied list stays empty");
});

test("a rule matches whole words at the start of the name", () => {
  assert.equal(startsWithName("Reports · Weekly (main)", "Reports"), true);
  assert.equal(startsWithName("reports: sales", "Reports"), true);
  assert.equal(startsWithName("Reportsx tune", "Reports"), false);
  assert.equal(startsWithName("Weekly Reports", "Reports"), false);
  assert.equal(startsWithName("Reports", "Reports"), true);
});

test("routines group by project, and a rule takes its routines out of their project", () => {
  const routines = [
    routine("e:1", "Basketball scout", "p-fantasy", "Fantasy"),
    routine("e:2", "Reports · Daily sales", "p-garden", "garden"),
    routine("e:3", "Daily inbox cleanup", "p-garden", "garden"),
    routine("e:4", "Football scout", "p-fantasy", "Fantasy"),
    routine("e:5", "Reports · Weekly (main)", "p-garden", "garden"),
    routine("e:6", "Garden morning intake", "p-garden", "garden"),
    routine("e:7", "Weekly Immich upgrade", "p-immich", "family-immich"),
  ];
  assert.deepEqual(routineGroupOf(routines[1], ["Reports"]), { id: "rule:reports", label: "Reports" });
  assert.deepEqual(ids(groupRoutines(routines, ["Reports"])), [
    ["project:p-fantasy", "Fantasy", ["e:1", "e:4"]],
    ["rule:reports", "Reports", ["e:2", "e:5"]],
    ["project:p-garden", "garden", ["e:3", "e:6"]],
    ["project:p-immich", "family-immich", ["e:7"]],
  ]);
  // Without the rule, Reports stays in its project.
  assert.deepEqual(ids(groupRoutines(routines, []))[1], ["project:p-garden", "garden", ["e:2", "e:3", "e:5", "e:6"]]);
  // No project known: a group of its own.
  assert.deepEqual(ids(groupRoutines([routine("e:8", "Solo")], [])), [["solo:e:8", "", ["e:8"]]]);
  assert.deepEqual(groupRoutines([], ["Reports"]), []);
});

test("a tile's name drops the group's name and a trailing note in parentheses", () => {
  assert.equal(shortRoutineName("Reports · Daily sales", "Reports"), "Daily sales");
  assert.equal(shortRoutineName("Reports · Weekly (main)", "Reports"), "Weekly");
  assert.equal(shortRoutineName("Weekly Immich upgrade (Sunday 3 AM Pacific)", ""), "Weekly Immich upgrade");
  assert.equal(shortRoutineName("(Paused)", ""), "(Paused)");
  assert.equal(shortRoutineName("Garden morning intake", "garden"), "Morning intake");
  assert.equal(shortRoutineName("Daily inbox cleanup", "garden"), "Daily inbox cleanup");
  assert.equal(shortRoutineName("Reports", "Reports"), "Reports", "never empty");
  assert.equal(shortRoutineName("Basketball scout", ""), "Basketball scout");
});

test("held order: rows keep the places last drawn, new ones follow in their own order", () => {
  const entries = groupRoutines(
    [routine("e:1", "A", "p1"), routine("e:2", "B", "p2"), routine("e:3", "C", "p1"), routine("e:4", "D", "p2")],
    [],
  );
  const previous = orderKeys(entries);
  assert.deepEqual(previous, ["project:p1", "e:1", "e:3", "project:p2", "e:2", "e:4"]);
  // Re-sorted since (p2 first, D before B) and a new routine E: held, nothing already drawn moves.
  const next = groupRoutines([routine("e:4", "D", "p2"), routine("e:5", "E", "p2"), routine("e:2", "B", "p2"), routine("e:3", "C", "p1"), routine("e:1", "A", "p1")], []);
  assert.deepEqual(orderKeys(holdOrder(next, previous)), ["project:p1", "e:1", "e:3", "project:p2", "e:2", "e:4", "e:5"]);
  assert.equal(holdOrder(next, null), next);
});

test("routine badge: what wants the owner, an unread result, else the time to the next run", () => {
  const now = new Date("2026-11-17T12:00:00Z");
  const feed = (entry) => parseBotFeedText(JSON.stringify({ version: 1, environmentId: "env1", bots: { t: { projectId: "p", ...entry } } }));
  const badge = (entry, bot = null) => routineBadge(feed(entry), "env1:t", bot, now);
  assert.deepEqual(badge({ nextRunAt: "2026-11-17T17:10:00Z" }), { kind: "next", text: "5h" });
  assert.deepEqual(badge({ nextRunAt: "2026-11-17T12:40:00Z" }), { kind: "next", text: "40m" });
  assert.deepEqual(badge({ nextRunAt: "2026-11-20T12:00:00Z" }), { kind: "next", text: "3d" });
  assert.deepEqual(badge({ nextRunAt: "2026-11-17T11:00:00Z" }), { kind: "next", text: "now" });
  assert.deepEqual(badge({ lastRun: "failed", nextRunAt: "2026-11-17T17:00:00Z" }), { kind: "failed", text: "" });
  assert.deepEqual(badge({}, { status: "done" }), { kind: "new", text: "" });
  assert.deepEqual(badge({}, { status: "attention" }), { kind: "attention", text: "" });
  assert.deepEqual(badge({ nextRunAt: "2026-11-17T17:00:00Z" }, { status: "working" }), { kind: "none", text: "" });
  assert.deepEqual(badge({ paused: true, nextRunAt: "2026-11-17T17:00:00Z" }), { kind: "none", text: "" });
  assert.deepEqual(badge({}), { kind: "none", text: "" });
  assert.equal(nextRunIn("nope", now), "");
});

test("bot feed: a routine's project title is read", () => {
  const feed = parseBotFeedText(JSON.stringify({ version: 1, environmentId: "env1", bots: { t: { routine: true, title: "X", projectId: "p", projectTitle: "  Fantasy   league " } } }));
  assert.equal(feed.entries.get("t").projectTitle, "Fantasy league");
});
