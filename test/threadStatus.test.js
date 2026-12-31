import assert from "node:assert/strict";
import { test } from "node:test";
import { createBotFeed, parseBotFeedText } from "../src/botFeed.js";
import { threadIdFromKey } from "../src/threadKey.js";
import { BOT_FEED_ENDPOINT } from "../src/hosts.js";
import { parseRowStatus } from "../src/threadStatus.js";
import { createFakeChromeStorage, createFakeRemote } from "./helpers.js";

test("parseRowStatus reads T3's status label from the row's aria-label", () => {
  const t = "[[t3plus:bot:v1]] Ops, with a comma";
  assert.equal(parseRowStatus(`${t}, Working, Ops project`, t), "working");
  assert.equal(parseRowStatus(`${t}, Goal`, t), "working");
  assert.equal(parseRowStatus(`${t}, Approval, P`, t), "attention");
  assert.equal(parseRowStatus(`${t}, Failed`, t), "failed");
  assert.equal(parseRowStatus(`${t}, Done, P`, t), "done");
  assert.equal(parseRowStatus(`${t}, Waiting`, t), "waiting");
  assert.equal(parseRowStatus(`${t}, Ops project`, t), "idle");
  assert.equal(parseRowStatus("something else", t), "idle");
});

test("bot feed: parses t3plus-bots.json by thread id", async () => {
  const text = JSON.stringify({
    version: 1,
    generatedAt: "2026-11-11T00:00:00Z",
    bots: {
      "thread:mcp:abc:1": { text: "  Ran   the nightly sync.\nAll green. ", role: "assistant", at: "2026-11-11T00:00:00Z" },
      bot1: { text: "check the deploy", role: "user" },
      "bad id": { text: "x" },
      empty: { text: "   " },
    },
  });
  const feed = parseBotFeedText(text);
  assert.deepEqual([...feed.entries.keys()], ["thread:mcp:abc:1", "bot1"]);
  assert.equal(threadIdFromKey("env-9:thread:mcp:abc:1"), "thread:mcp:abc:1", "thread ids may contain colons");
  assert.equal(feed.entries.get("thread:mcp:abc:1").text, "Ran the nightly sync. All green.", "whitespace collapsed");
  assert.equal(feed.entries.get("bot1").role, "user");
  for (const bad of ["", "nope", "{}", JSON.stringify({ version: 2, bots: {} })]) assert.equal(parseBotFeedText(bad), null);

  // Loads through the background fetcher, caches, and falls back to the cache.
  const storage = createFakeChromeStorage();
  const remote = createFakeRemote({ ok: true, status: 200, text });
  const loader = createBotFeed({ area: storage.area, fetchRemote: remote });
  assert.equal((await loader.load()).entries.size, 2);
  assert.deepEqual(remote.calls, [BOT_FEED_ENDPOINT]);
  remote.response = { ok: false, status: 0, error: "offline" };
  assert.equal((await loader.load()).entries.size, 2, "cached copy");
});

test("bot feed carries model and computer (shown in Settings)", async () => {
  const { botMetaText } = await import("../src/botFeed.js");
  const feed = parseBotFeedText(JSON.stringify({ version: 1, bots: { b1: { text: "", model: "GPT-6.1 Sol", computer: "Studio" }, b2: { text: "hi" } } }));
  assert.equal(botMetaText(feed, "env:b1"), "GPT-6.1 Sol · Studio");
  assert.equal(botMetaText(feed, "env:b2"), "");
  assert.equal(botMetaText(null, "env:b1"), "");
});
