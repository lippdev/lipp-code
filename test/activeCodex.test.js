import test from "node:test";
import assert from "node:assert/strict";
import { accountFeed, activeCodex, limitInstance } from "../src/activeCodex.js";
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
