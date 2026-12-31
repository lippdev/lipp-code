import { createDom, createFakeChromeStorage, settle } from "./helpers.js";
import { createHomeView } from "../src/homeWidgets.js";
import { STORAGE_KEYS } from "../src/config.js";
import test from "node:test";
import assert from "node:assert/strict";
import { accountFeed, activeCodex, createCodexReader, limitInstance } from "../src/activeCodex.js";
import { feedOf, mergeReading } from "../src/pageUsage.js";
import { poolModel } from "../src/homeData.js";

test("switching Codex instances isolates weekly balance, resets and chart history", () => {
  const now = Date.now();
  const accounts = [24, 0, 0].map((usedPercent, i) => ({
    label: "Account " + i, instanceId: "instance-" + i, id: String(i),
    windows: [{ kind: "weekly", label: "Weekly", durationMins: 10080, usedPercent,
      resetsAt: new Date(now + (i + 1) * 86400000).toISOString() }],
  }));
  const record = mergeReading({ limits: {}, series: {}, days: {} }, { limits: { codex: accounts } }, now);
  const feed = feedOf(record, now);
  const props = { activeInstanceId: "instance-0", instanceEntries: accounts.map((a) => ({ ...a, driverKind: "codex" })) };
  const doc = { querySelector: () => ({ __reactFiber$test: { memoizedProps: props } }) };
  for (const [index, left] of [76, 100, 100].entries()) {
    props.activeInstanceId = accounts[index].instanceId;
    const selected = accountFeed(feed, activeCodex(doc));
    const pool = poolModel(selected, "codex", now);
    assert.equal(pool.cap, 100);
    assert.equal(pool.left, left);
    assert.deepEqual(selected.codexSeries, [{ t: now, left, cap: 100 }]);
    assert.deepEqual(selected.codex.accounts, [feed.codex.accounts[index]]);
  }
  assert.equal(accountFeed(feed, null).codex, null);
  assert.equal(limitInstance({ __reactFiber$test: { memoizedProps: { account: { namedBy: accounts[0] } } } }), "instance-0");
});

test("Codex charts use the active instance before Usage opens, refresh within a minute and cache only safe fields", async t => {
  const dom = createDom("/env1/a", "<button data-chat-provider-model-picker></button>");
  const doc = dom.window.document;
  t.after(() => dom.window.close());
  const storage = createFakeChromeStorage();
  const now = new Date("2026-12-30T10:00:00Z");
  const limits = { checkedAt: now.toISOString(), credentialFingerprint: "private", windows: [
    { kind: "session", usedPercent: 55 },
    { kind: "weekly", usedPercent: 19, resetsAt: "2027-01-03T10:00:00Z" },
  ] };
  const first = { instanceId: "one", driverKind: "codex", displayName: "Shared", snapshot: { usageLimits: limits } };
  const second = { instanceId: "two", driverKind: "codex", displayName: "Shared" };
  const props = { activeInstanceId: "one", environmentId: "env1", instanceEntries: [first, second] };
  doc.querySelector("button").__reactFiber$t = { memoizedProps: props };
  const view = createHomeView(doc, { variant: "pool", codexReader: createCodexReader(storage.area) });
  t.after(() => view.destroy());
  const update = () => {
    view.update({ feed: null, kind: "codex", now });
    return view.element.querySelector(".t3plus-w-big-num")?.textContent;
  };
  assert.equal(update(), "81%");
  assert.ok(view.element.querySelector(".t3plus-w-plot"));
  limits.windows[1].usedPercent = 26;
  assert.equal(update(), "74%");
  first.snapshot = null;
  assert.equal(update(), "74%");
  props.activeInstanceId = "two";
  assert.equal(update(), undefined);
  assert.equal(view.element.textContent, "");
  second.usageLimits = { windows: [{ kind: "weekly", usedPercent: 100 }] };
  assert.equal(update(), "0%");
  props.activeInstanceId = "one";
  props.environmentId = "env2";
  assert.equal(update(), undefined);
  props.environmentId = "env1";
  await settle();
  const saved = JSON.stringify(storage.area.data.get(STORAGE_KEYS.codexReadings));
  assert.doesNotMatch(saved, /private|credential|Shared/);
  const reader = createCodexReader(storage.area);
  await reader.restore();
  assert.equal(poolModel(reader.select(doc, null, +now), "codex", +now).left, 74);
  assert.equal(reader.select(doc, null, Date.parse("2027-01-04T00:00Z")).codex, null);
});

test("partial or stale readings do not replace the active account during a picker remount", () => {
  const now = Date.now();
  const reader = createCodexReader();
  const entry = { driverKind: "codex", instanceId: "a", displayName: "Work" };
  const props = { activeInstanceId: "a", instanceEntries: [entry], environmentId: "env" };
  const picker = { __reactFiber$t: { memoizedProps: props } };
  const section = { __reactFiber$t: { memoizedProps: { providerInstanceId: "a", environmentId: "env" } } };
  let mounted = true;
  const doc = { querySelector: selector => selector.includes("picker") ? mounted && picker : section };
  const limits = { codex: [{ label: "Work", instanceId: "a", windows: [{ kind: "weekly", usedPercent: 42 }] }] };
  const feed = feedOf(mergeReading({ limits: {}, series: {}, days: {} }, { limits }, now), now);
  assert.equal(poolModel(reader.select(doc, feed, now), "codex", now).left, 58);
  entry.usageLimits = { checkedAt: new Date(now - 1000).toISOString(), windows: [{ kind: "weekly", usedPercent: 90 }] };
  assert.equal(poolModel(reader.select(doc, null, now), "codex", now).left, 58);
  entry.usageLimits = { windows: [{ kind: "session", usedPercent: 1 }, { kind: "weekly", usedPercent: null }] };
  assert.equal(poolModel(reader.select(doc, null, now), "codex", now).left, 58);
  mounted = false;
  assert.equal(poolModel(reader.select(doc, null, now), "codex", now).left, 58);
  section.__reactFiber$t.memoizedProps.providerInstanceId = "b";
  assert.equal(reader.select(doc, feed, now).codex, null);
});
