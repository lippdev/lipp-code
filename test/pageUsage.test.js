import { createHomeView } from "../src/homeWidgets.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { STORAGE_KEYS, T3PLUS } from "../src/config.js";
import { poolModel, tokenSeries } from "../src/homeData.js";
import { createPageUsage, createUsageReader, feedOf, mergeReading, parseDuration, parseLimitLabel, readDays, readLimits, readWholePage } from "../src/pageUsage.js";
import { routePath } from "../src/route.js";
import { createApp, createDom, createFakeChromeStorage, settle } from "./helpers.js";

const HOUR = 3600000;
const NOW = new Date(2026, 11, 28, 15, 0, 0).getTime();
const empty = { version: 1, limits: {}, series: {}, days: {} };

// T3's Usage page as app.t3.codes renders it (2026-12-28): toggles, a breadcrumb with two
// filters, one section per provider on Limits, and a screen-reader table beside the chart.
const LIMITS = {
  Codex: { Session: ["A: 40% left, resets in 3h 59m, 80% of the window left"], Weekly: ["A: 86% left, resets in 6d 22h, 99% of the window left", "B: 30% left, resets in 2d 4h, 31% of the window left"] },
  Antigravity: { Weekly: ["Antigravity: 28% left, resets in 1d 1h"] },
  Claude: { Session: ["Work: 97% left, resets in 4h 36m"], Weekly: ["Work: 54% left, resets in 3d 21h"], Fable: ["Work: 100% left, resets in 3d 21h"], "Monthly spend": ["Work: 24% left"] },
};
const limitsHtml = (limits = LIMITS) => Object.entries(limits).map(([name, pools]) => `<section><div><h2><span><svg></svg></span>${name}</h2></div>${Object.entries(pools).map(([title, labels]) =>
  `<div><div><span>${title}</span></div><div class="@container/pool min-w-0"><div>${labels.map((label, i) => `<button aria-label="${label}" style="grid-column:${i + 1}"></button><button><span>Segment</span></button>`).join("")}</div></div></div>`).join("")}</section>`).join("");
const tableHtml = (metric, rows) => `<div class="sr-only"><table><caption>${metric === "Cost" ? "Daily cost by provider" : "Daily processed tokens by provider"}</caption>
  <thead><tr><th>Day</th><th>Codex</th><th>Claude Code</th><th>OpenCode</th><th>Total</th></tr></thead>
  <tbody>${rows.map((r) => `<tr><th>${r[0]}</th>${r.slice(1).map((v) => `<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const ROWS = {
  Tokens: { "30 days": [["Dec 28", "300M", "1.23B", "0", "1.53B"]], "90 days": [["Dec 30", "1M", "0", "0", "1M"], ["Sep 30", "406M", "0", "0", "406M"], ["Dec 28", "300M", "1.23B", "0", "1.53B"]] },
  Cost: { "30 days": [["Dec 28", "$388.53", "$1,034.55", "$0.00", "$1,423.08"]], "90 days": [["Sep 30", "$12.00", "$0.00", "$0.00", "$12.00"], ["Dec 28", "$388.53", "$1,034.55", "$0.00", "$1,423.08"]] },
};

/** A page whose toggles work like T3's: a click renders in a microtask. Counts what was shown. */
function usagePage(dom, { metric = "Tokens", range = "30 days", filter = "All environments" } = {}) {
  const doc = dom.window.document;
  const shown = [];
  const state = { metric, range };
  const host = doc.createElement("main");
  doc.body.append(host);
  const render = () => {
    const toggle = (name, on) => `<button data-slot="toggle" aria-pressed="${on}" title="${name}">${name}</button>`;
    host.innerHTML = `<nav aria-label="Usage breadcrumb"><h1>Usage</h1><button>${filter}</button><button>All providers</button></nav>
      ${["Cost", "Tokens", "Limits"].map((m) => toggle(m, m === state.metric)).join("")}
      ${state.metric === "Limits" ? "" : ["Past 24h", "30 days", "90 days"].map((r) => toggle(r, r === state.range)).join("")}
      <div data-slot="scroll-area-viewport"><div>${state.metric === "Limits" ? limitsHtml() : tableHtml(state.metric, ROWS[state.metric][state.range] ?? [])}</div></div>`;
    shown.push(`${state.metric}/${state.range}`);
  };
  host.addEventListener("click", (event) => {
    const name = event.target.closest("button")?.textContent;
    queueMicrotask(() => {
      if (["Cost", "Tokens", "Limits"].includes(name)) state.metric = name;
      else if (/24h|days/.test(name)) state.range = name;
      else return;
      render();
    });
  });
  render();
  return { state, shown, host, render };
}

test("T3's labels: percent left, reset time and account name", () => {
  assert.equal(parseDuration("2d 4h"), 52 * HOUR);
  assert.equal(parseDuration("12m"), 12 * 60000);
  assert.equal(parseDuration(""), null);
  const limit = parseLimitLabel("Team: EU: 62% left, resets in 3h 0m, 80% of the window left, 2 reset credits banked", NOW);
  assert.deepEqual(limit, { name: "Team: EU", usedPercent: 38, resetsAt: new Date(NOW + 3 * HOUR).toISOString() });
  assert.equal(parseLimitLabel("A: 0% left", NOW).resetsAt, null);
  assert.equal(parseLimitLabel("A: 5% left, resets now", NOW).resetsAt, new Date(NOW).toISOString());
  assert.equal(parseLimitLabel("Refresh limits", NOW), null);
});

test("the Limits tab: Codex and Claude accounts by column, sessions and weeks only", () => {
  const dom = createDom("/usage", limitsHtml());
  const limits = readLimits(dom.window.document, NOW);
  assert.deepEqual(Object.keys(limits).sort(), ["antigravity", "claude", "codex"]);
  assert.deepEqual(limits.codex.map((a) => [a.id, a.label, a.windows.map((w) => [w.kind, w.usedPercent])]), [["codex-1", "A", [["session", 60], ["weekly", 14]]], ["codex-2", "B", [["weekly", 70]]]]);
  assert.deepEqual(limits.claude[0].windows.map((w) => w.kind), ["session", "weekly"], "Fable and monthly spend are not part of the pool");
  dom.window.document.body.innerHTML = limitsHtml({ Claude: { Weekly: ["someone@example.com: 10% left"] } });
  assert.equal(JSON.stringify(readLimits(dom.window.document, NOW)).includes("@"), false, "an address is never kept");
  dom.window.document.body.innerHTML = "<section><h2>Totals</h2></section>";
  assert.equal(readLimits(dom.window.document, NOW), null);
});

test("the chart's table: amounts per day and provider, with last year's days in last year", () => {
  const dom = createDom("/usage", tableHtml("Tokens", [...ROWS.Tokens["90 days"], ["Dec 31", "2K", "0", "0", "2K"]]));
  const { metric, days } = readDays(dom.window.document, NOW);
  assert.equal(metric, "tokens");
  assert.deepEqual(days["2026-12-28"], { codex: 3e8, claude: 1.23e9, opencode: 0 });
  assert.equal(days["2026-09-30"].codex, 4.06e8);
  assert.equal(days["2025-12-31"].codex, 2000, "a day that has not come yet is last year's");
  dom.window.document.body.innerHTML = tableHtml("Cost", ROWS.Cost["30 days"]);
  assert.deepEqual(readDays(dom.window.document, NOW), { metric: "cost", days: { "2026-12-28": { codex: 388.53, claude: 1034.55, opencode: 0 } } });
});

test("a page filtered to one computer or provider is not recorded", () => {
  const dom = createDom("/usage", "");
  usagePage(dom, { filter: "studio-mac", metric: "Limits" });
  assert.equal(readLimits(dom.window.document, NOW), null);
  dom.window.document.body.replaceChildren();
  usagePage(dom, { filter: "studio-mac" });
  assert.equal(readDays(dom.window.document, NOW), null);
});

test("readings add up to the home feed's shape: pools, their line, activity and spend", () => {
  const dom = createDom("/usage", limitsHtml());
  const limits = readLimits(dom.window.document, NOW);
  dom.window.document.body.innerHTML = tableHtml("Tokens", ROWS.Tokens["90 days"]);
  const tokens = readDays(dom.window.document, NOW);
  dom.window.document.body.innerHTML = tableHtml("Cost", ROWS.Cost["90 days"]);
  const cost = readDays(dom.window.document, NOW);
  const record = [{ limits }, { days: tokens }, { days: cost }].reduce((r, reading) => mergeReading(r, reading, NOW), empty);
  const feed = feedOf(record, NOW);
  assert.equal(feed.source, "page");
  const gravity = poolModel(feed, "antigravity", NOW);
  assert.deepEqual([gravity.left, gravity.cap], [28, 100]);
  assert.equal(gravity.nextRefill.at, NOW + 25 * HOUR);
  assert.equal(feed.antigravitySeries[0].left, 28);
  const pool = poolModel(feed, "codex", NOW);
  assert.deepEqual([pool.left, pool.cap], [116, 200]);
  assert.equal(pool.nextRefill.at, NOW + 52 * HOUR);
  assert.deepEqual(tokenSeries(feed, new Date(NOW)).month.claude, { cost: 1034.55, tokens: 1.23e9 });
  assert.equal(feed.aiActivity.get("2026-12-28").total, 1.53e9);
  assert.deepEqual(record.series.codex, [[NOW / 1000, 116, 200]]);

  // Ten minutes on nothing moved: one more point. A minute on: none, unless what is left moved.
  const later = mergeReading(record, { limits }, NOW + 60000);
  assert.equal(later.series.codex.length, 1);
  assert.equal(mergeReading(record, { limits }, NOW + 600000).series.codex.length, 2);
  const used = structuredClone(limits);
  used.codex[0].windows[1].usedPercent = 20;
  assert.deepEqual(mergeReading(record, { limits: used }, NOW + 60000).series.codex.at(-1).slice(1), [110, 200]);

  // A computer that is offline today does not take its past away.
  const smaller = mergeReading(record, { days: { metric: "tokens", days: { "2026-12-28": { codex: 5 } } } }, NOW);
  assert.deepEqual(smaller.days["2026-12-28"].tokens, { codex: 3e8, claude: 1.23e9, opencode: 0 });
});

test("a page that is still loading neither shrinks the pool nor dents its line", () => {
  const account = (n) => ({ id: `codex-${n}`, label: `${n}`, plan: "", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 10, resetsAt: null }] });
  const all = { codex: [1, 2, 3].map(account) };
  const one = { codex: [account(1)] };
  const record = mergeReading(empty, { limits: all }, NOW);
  const later = NOW + HOUR;
  assert.equal(mergeReading(record, { limits: one, settled: false }, later).limits.codex.accounts.length, 3, "one of three has answered so far");
  assert.equal(mergeReading(record, { limits: one }, later).limits.codex.accounts.length, 1, "two accounts really are gone");
  const first = mergeReading(empty, { limits: one, settled: false }, NOW);
  assert.deepEqual(mergeReading(first, { limits: all, settled: false }, NOW + 4000).series.codex, [[NOW / 1000 + 4, 270, 300]], "a first visit starts with the full pool");
});

test("a week that reset since the last reading counts as full, and the pace needs no history", () => {
  const limits = { codex: [{ id: "codex-1", label: "A", plan: "", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 60, resetsAt: new Date(NOW + 48 * HOUR).toISOString() }] }] };
  const record = mergeReading(empty, { limits }, NOW);
  // 60% in five days is half a percent an hour: 40% lasts past the reset two days away.
  const pool = poolModel(feedOf(record, NOW), "codex", NOW);
  assert.equal(Math.round(pool.projected.find((p) => p.t === NOW + 24 * HOUR).left), 28);
  assert.equal(pool.runsOutAt, null);
  assert.equal(poolModel(feedOf(record, NOW + 49 * HOUR), "codex", NOW + 49 * HOUR).left, 100);
});

test("the whole page is read in one go, and the tab and range that were shown come back", async () => {
  for (const start of [{ metric: "Tokens" }, { metric: "Limits" }, { metric: "Cost", range: "Past 24h" }]) {
    const dom = createDom("/usage", "");
    const page = usagePage(dom, start);
    let painted = false;
    setTimeout(() => { painted = true; }, 0);
    const { readings, complete } = await readWholePage(dom.window.document, NOW);
    assert.equal(painted, false, "only microtasks: the browser had no chance to paint");
    assert.equal(complete, true);
    assert.deepEqual(readings.map((r) => (r.limits ? "limits" : r.days.metric)), ["limits", "tokens", "cost"]);
    assert.ok(readings[1].days.days["2026-09-30"], "the 90-day range");
    assert.deepEqual(page.state, { metric: "Tokens", range: "30 days", ...start });
  }
});

test("a computer T3 is still waiting for makes the reading incomplete", async () => {
  const dom = createDom("/usage", "");
  usagePage(dom, { filter: "All environments<span>1 environment still scanning; totals are partial</span>" });
  const { readings, complete } = await readWholePage(dom.window.document, NOW);
  assert.equal(readings.length, 3, "what is there already counts");
  assert.equal(complete, false);
});

for (const surface of ["web", "desktop"]) test(`${surface}: without a feed, one card starts the graphs; opening T3's Usage page once fills all five`, async () => {
  const path = (route) => (surface === "web" ? route : `t3code://app/#${route}`);
  const HERO = `<main><div data-workspace-area="conversation"><div></div></div><div data-chat-composer-overlay="true" class="pointer-events-none absolute inset-0 z-20 flex flex-col">
    <div class="chat-composer-lane"><div data-chat-composer-stack="true"><div class="absolute bottom-full"><h1>What should we build?</h1></div>
    <div data-chat-composer-surface="true"><div data-chat-composer-body="true"><div data-testid="composer-editor"></div></div></div></div></div></div></main>`;
  const dom = createDom("/draft/abc", HERO);
  if (surface === "desktop") dom.reconfigure({ url: path("/draft/abc") });
  const doc = dom.window.document;
  const storage = createFakeChromeStorage();
  const { app } = createApp(dom, storage, { homeFeed: createPageUsage({ area: storage.area }) });
  const titles = () => [...doc.getElementById(T3PLUS.homeId)?.querySelectorAll("h3") ?? []].map((el) => el.textContent);
  const wait = async () => { app.watcher.flush(); await settle(); await settle(); app.watcher.flush(); };
  try {
    await app.start();
    await wait();
    assert.deepEqual(titles(), ["Usage graphs"]);
    doc.querySelector(".t3plus-w-start-button").click();
    assert.equal(routePath(dom.window), "/usage");

    doc.body.replaceChildren();
    const page = usagePage(dom);
    await wait();
    assert.equal(page.state.metric, "Limits", "the button leads to the limits");
    await wait();
    assert.equal(doc.querySelectorAll(".t3plus-limits-graph").length, 3, "the graphs show there right away");
    for (const metric of ["Tokens", "Cost"]) { page.state.metric = metric; page.render(); await wait(); }

    dom.reconfigure({ url: surface === "web" ? "https://app.t3.codes/draft/abc" : path("/draft/abc") });
    doc.body.innerHTML = HERO;
    const picker = doc.createElement("button");
    picker.setAttribute("data-chat-provider-model-picker", "");
    picker.__reactFiber$t = { memoizedProps: { activeInstanceId: "a", instanceEntries: [
      { driverKind: "codex", instanceId: "a", displayName: "A" },
    ] } };
    doc.body.append(picker);
    await wait();
    assert.deepEqual(titles(), ["Codex · A", "Claude pool", "Antigravity pool", "Activity", "Usage"]);
    assert.ok(storage.area.data.get(STORAGE_KEYS.pageUsage).series.codex.length);
  } finally {
    app.stop();
    dom.window.close();
  }
});

test("the reader waits for a still page, and stops when the page goes", async () => {
  const dom = createDom("/usage", "");
  const doc = dom.window.document;
  const page = usagePage(dom);
  const timers = [];
  const win = { console, setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: () => {} };
  const saved = [];
  let clock = NOW;
  const reader = createUsageReader({ win, doc, now: () => clock, onFeed: () => {}, store: { record: async (readings) => { saved.push(...readings); } } });
  reader.sync(true);
  assert.equal(saved.length, 1, "the shown tab is recorded at once");
  reader.sync(true);
  assert.equal(saved.length, 1, "and not again while nothing changed");
  page.host.querySelector('[data-slot="scroll-area-viewport"]').scrollTop = 40;
  await timers.shift().fn();
  assert.equal(page.shown.length, 1, "scrolled down: the tabs stay put");
  page.host.querySelector('[data-slot="scroll-area-viewport"]').scrollTop = 0;
  clock += 5000;
  await timers.shift().fn();
  await timers.shift().fn();
  assert.ok(page.shown.length > 4);
  assert.equal(saved.length, 4);
  reader.sync(false);
  const before = page.shown.length;
  for (const timer of timers) await timer.fn();
  assert.equal(page.shown.length, before);
  dom.window.close();
});

test("Antigravity renders both model families from the picker before Usage is opened", () => {
  const dom = createDom("/draft/a", '<button data-chat-provider-model-picker></button>');
  const doc = dom.window.document;
  const windows = ["gemini-weekly", "gemini-5h", "3p-weekly", "3p-5h"].map((id, i) => ({
    id, kind: id.endsWith("5h") ? "session" : "weekly", usedPercent: i * 10,
  }));
  const entry = { instanceId: "ag", driverKind: "antigravity", snapshot: { usageLimits: { windows } } };
  doc.querySelector("button").__reactFiber$test = { memoizedProps: { activeInstanceId: "ag", instanceEntries: [entry] } };
  const view = createHomeView(doc, { variant: "pool" });
  view.update({ kind: "antigravity", feed: null });
  assert.ok(view.element.querySelector(".t3plus-w-plot"));
  assert.match(view.element.textContent, /Antigravity · Gemini/);
  assert.match(view.element.textContent, /100%/);
  doc.querySelector("button").__reactFiber$test.memoizedProps.model = "claude-opus";
  view.update({ kind: "antigravity", feed: null });
  assert.match(view.element.textContent, /Claude \/ GPT/);
  assert.match(view.element.textContent, /80%/);
  assert.ok(view.element.querySelector(".t3plus-w-plot"));
  dom.window.close();
});

test("Antigravity reads prefixed periods and used percentages from Limits", () => {
  const dom = createDom("/usage", limitsHtml({ Antigravity: {
    Weekly: ["A: 96% left"], Session: ["A: 4% used"],
    "Claude and GPT weekly": ["A: 14% used"], "Claude and GPT session": ["A: 25% left"],
  } }));
  const limits = readLimits(dom.window.document, NOW);
  const feed = feedOf(mergeReading(empty, { limits }, NOW), NOW);
  assert.equal(feed.gravityHistory.Gemini[0].left, 96);
  assert.equal(feed.gravityHistory["Claude / GPT"][0].left, 86);
  assert.deepEqual(feed.antigravity[0].windows.map(w => w.usedPercent), [4, 4, 14, 75]);
  dom.window.close();
});
