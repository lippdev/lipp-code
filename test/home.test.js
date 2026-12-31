import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activityStats,
  dailyActivity,
  dayKey,
  formatTokens,
  heatmap,
  parseHomeFeedText,
  poolModel,
  profileProjectSet,
  projectPool,
  tokenSeries,
} from "../src/homeData.js";
import { T3PLUS } from "../src/config.js";
import { createTooltip } from "../src/homeTooltip.js";
import { createHomeView, HEAT_WEEKS } from "../src/homeWidgets.js";
import { createApp, createDom, createFakeChromeStorage, createFakeRemote, settle } from "./helpers.js";

const NOW = new Date(2026, 10, 12, 1, 0, 0); // Thu Nov 12 2026, local
const FEED = {
  version: 1,
  generatedAt: "2026-11-12T06:00:00Z",
  projects: [
    { title: "billing", root: "C:\\Users\\me\\projects\\billing" },
    { title: "notes", root: "C:\\Users\\me\\projects\\notes" },
  ],
  activity: {
    "2026-11-10": [[0, 2, 30], [1, 1, 5]],
    "2026-11-11": [[0, 1, 4]],
    "2026-11-12": [[1, 3, 12]],
    "2026-10-05": [[0, 4, 20]],
    "2026-10-11": [[0, 1, 1]],
  },
  spend: {
    "2026-11-11": { codex: [3, 1000], claude: [7, 2000] },
    "2026-10-10": { codex: [1, 10] },
  },
  limits: {
    claude: [{ id: "claudeAgent", label: "Claude", windows: [
      { label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 85, resetsAt: "2026-11-14T10:00:00Z" },
      { label: "Session", kind: "session", durationMins: 300, usedPercent: 13, resetsAt: "2026-11-12T08:40:00Z" },
      { label: "Monthly spend", kind: "monthly", durationMins: null, usedPercent: 39 },
      { label: "Bad", usedPercent: "x" },
    ] }],
    codex: { accounts: [
      { label: "Team", plan: "ChatGPT Pro 100 Subscription", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 50, resetsAt: "2026-11-15T00:00:00Z" }] },
      { label: "Personal", plan: "ChatGPT Plus Subscription", windows: [
        { label: "Session", kind: "session", durationMins: 300, usedPercent: 40 },
        { label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 100, resetsAt: "2026-11-13T00:00:00Z" },
      ] },
      { label: "School", plan: "ChatGPT Plus Subscription", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 0 }] },
    ] },
  },
  // Codex pool every 30 minutes over the last day, falling 10 points an hour: 840 -> 600.
  codexSeries: Array.from({ length: 49 }, (_, i) => [Date.UTC(2026, 10, 11, 6) / 1000 + i * 1800, 840 - i * 5, 1200]).concat([["bad"]]),
  claudeSeries: [[Date.UTC(2026, 10, 12, 5) / 1000, 115, 200]],
};
const feed = () => parseHomeFeedText(JSON.stringify(FEED));
const notesOnly = { id: "notes", includeAll: false, projects: ["C:\\Users\\me\\projects\\notes"], excludeProjects: [], threads: [] };
const allButNotes = { id: "work", includeAll: true, projects: [], excludeProjects: ["C:\\Users\\me\\projects\\notes"], threads: [] };

test("home feed parses, validates and drops bad entries", () => {
  const f = feed();
  assert.equal(f.projects.length, 2);
  assert.equal(f.claude[0].windows.length, 3, "malformed window dropped");
  for (const bad of ["", "nope", "{}", JSON.stringify({ version: 2 })]) assert.equal(parseHomeFeedText(bad), null);
});

test("activity follows the active profile and fills a 26-week heatmap ending today", () => {
  const f = feed();
  const all = dailyActivity(f, profileProjectSet(f, null));
  assert.deepEqual(all.get("2026-11-10"), { threads: 3, runs: 35 });
  const sh = dailyActivity(f, profileProjectSet(f, notesOnly));
  assert.deepEqual([...sh.keys()].sort(), ["2026-11-10", "2026-11-12"], "only notes");
  const al = dailyActivity(f, profileProjectSet(f, allButNotes));
  assert.equal(al.has("2026-11-12"), false, "notes excluded from work");

  const map = heatmap(all, NOW, 26);
  assert.equal(map.columns.length, 26);
  assert.ok(map.columns.every((c) => c.length === 7));
  const cells = map.columns.flat();
  const today = cells.find((c) => c.today);
  assert.equal(today.key, dayKey(NOW));
  assert.ok(today.level > 0);
  assert.ok(cells.filter((c) => c.future).every((c) => c.level === 0), "no levels in the future");
  assert.equal(map.threads, 12);
  assert.equal(map.runs, 72);
  assert.equal(Math.max(...cells.map((c) => c.level)), 4);
});

test("Codex pool: Plus weeks (Pro = 10x), recorded line, projection at the recorded pace with weekly refills", () => {
  const f = feed();
  assert.equal(f.codexSeries.length, 49, "malformed point dropped");
  const now = Date.UTC(2026, 10, 12, 6);
  const pool = poolModel(f, "codex", now);
  assert.equal(pool.cap, 1200);
  assert.equal(pool.left, 500 + 0 + 100);
  const { burn } = projectPool({ recorded: f.codexSeries, left: pool.left, cap: pool.cap, refills: [], now, until: now + 3600000 });
  assert.ok(Math.abs(burn - 10) < 0.01, "10 points an hour, from the last day of the recorded line");
  assert.equal(pool.recorded.at(-1).left, 600, "the line ends at the live value");
  const personal = { id: "Personal", label: "Personal", at: Date.UTC(2026, 10, 13), amount: 100 };
  assert.deepEqual(pool.nextRefill, { at: personal.at, until: personal.at, amount: 100, parts: [personal] }, "Personal's week comes back first");
  // Projection: 600 falling 10/h; Personal resets to 100 at 18h, Team resets to 1000 at 66h.
  const at = (h) => Math.round(pool.projected.find((p) => p.t === now + h * 3600000).left);
  assert.equal(at(17.5), 425);
  assert.equal(at(18), 520, "refill lands");
  assert.equal(at(65.5), 45);
  assert.equal(at(66), 1013, "Team's full week comes back");
  assert.equal(pool.runsOutAt, null, "lasts the 3-day window");
  const tight = poolModel({ ...f, codexSeries: f.codexSeries.map((p) => ({ ...p, left: p.left * 3 })) }, "codex", now);
  assert.equal(tight.runsOutAt, now + 23.5 * 3600000, "30/h: 60 left at 18h, +100, out by 23.5h");
  assert.ok(pool.projected.every((p) => p.left >= 0 && p.left <= pool.cap));
  assert.equal(projectPool({ recorded: [], left: 50, cap: 100, refills: [], now, until: now + 86400000 }).runsOutAt, null, "no history: flat");
});

test("Claude pool adds up each account's weekly window (100% each)", () => {
  const pool = poolModel(feed(), "claude", Date.UTC(2026, 10, 12, 6));
  assert.equal(pool.cap, 100);
  assert.equal(pool.left, 15);
  assert.equal(poolModel(parseHomeFeedText(JSON.stringify({ ...FEED, limits: { claude: [], codex: null } })), "claude"), null);
});

test("activity numbers and the token series", () => {
  const f = feed();
  const stats = activityStats(dailyActivity(f, profileProjectSet(f, null)), NOW);
  assert.deepEqual(stats, { week: 51, streak: 3, best: 35 });
  const t = tokenSeries(f, NOW, 14);
  assert.equal(t.days.length, 14);
  assert.equal(t.days.at(-1), dayKey(NOW));
  assert.deepEqual(t.series.map((x) => x.provider), ["codex", "claude"]);
  assert.equal(t.series[1].values.at(-2), 2000);
  assert.deepEqual(t.month.claude, { cost: 7, tokens: 2000 });
  assert.equal(formatTokens(27836752), "28M");
  assert.equal(formatTokens(1500000000), "1.5B");
});

test("usage keeps a provider in the historical legend after its last usage leaves the window", () => {
  const f = feed();
  f.spend.set("2026-09-01", { claude_removed: [12, 9000] });
  const t = tokenSeries(f, NOW, 14);
  assert.deepEqual(t.series.map((x) => x.provider), ["codex", "claude", "claude_removed"]);
  assert.deepEqual(t.series.at(-1).values, Array(14).fill(0));
});

// T3's draft hero (ChatView.tsx @ da36859c): the overlay fills the pane (inset-0, a flex
// column) and the composer stack holds the composer; the headline hangs above it.
const HERO_CLASS = "pointer-events-none absolute inset-0 z-20 flex flex-col before:basis-[max(0px,calc(50%-5rem))] *:shrink-0";
const OLD_HERO_CLASS = "pointer-events-none absolute inset-0 z-20 flex items-center";
const DOCKED_CLASS = "pointer-events-none absolute inset-x-0 bottom-0 z-20";
const HERO = `
  <div data-slot="sidebar-inner"><ul>
    <li data-thread-item="env1:a1"><div role="button" data-sidebar-row="env1:a1" aria-label="Fix login, billing"><span class="sr-only">Fix login</span>
      <div class="relative z-10"><div><span>billing</span><span class="group/sidebar-status-slot"><span>5h</span><button type="button">Settle</button></span></div><div><span aria-hidden="true">Fix login</span></div></div></div></li>
  </ul></div>
  <main><div data-workspace-area="conversation"><div class="h-full min-h-0 bg-background"></div></div>
    <div data-chat-composer-overlay="true" class="${HERO_CLASS}">
      <div class="chat-composer-lane w-full"><div data-chat-composer-stack="true" class="relative">
        <div class="absolute inset-x-0 bottom-full"><h1>What should we build?</h1></div>
        <div class="relative z-10"><div data-chat-composer-surface="true"><div data-chat-composer-body="true"><div data-testid="composer-editor"></div></div></div></div>
      </div></div>
    </div></main>`;

test("app: without a home feed there are no cards waiting for one", async () => {
  const dom = createDom("/draft/abc", HERO);
  const { app } = createApp(dom, createFakeChromeStorage(), { homeFeed: null });
  try {
    await app.start();
    app.watcher.flush();
    assert.equal(dom.window.document.getElementById(T3PLUS.homeId), null);
    assert.equal(dom.window.document.documentElement.hasAttribute(T3PLUS.homeAttr), false);
  } finally {
    app.stop();
    dom.window.close();
  }
});

test("app: four compact cards mount under the hero composer (and only there) and follow settings", async () => {
  const storage = createFakeChromeStorage();
  const remote = createFakeRemote({ ok: true, status: 200, text: JSON.stringify(FEED) });
  const homeFeed = (await import("../src/homeData.js")).createHomeFeed({ area: storage.area, fetchRemote: remote });
  const dom = createDom("/draft/abc", HERO);
  const doc = dom.window.document;
  const { app } = createApp(dom, storage, { homeFeed });
  try {
    await app.start();
    await new Promise((r) => setTimeout(r, 0));
    app.watcher.flush();

    const home = doc.getElementById(T3PLUS.homeId);
    assert.ok(home, "mounted");
    assert.equal(home.parentElement, doc.querySelector('[data-chat-composer-stack="true"]'), "inside T3's composer stack");
    assert.ok(doc.documentElement.hasAttribute(T3PLUS.homeAttr));
    assert.deepEqual([...home.querySelectorAll(".t3plus-w-head h3")].map((e) => e.textContent), ["Codex pool", "Claude pool", "Activity", "Usage"]);
    assert.equal(home.querySelectorAll(".t3plus-w-cell").length, HEAT_WEEKS * 7);
    assert.match(home.querySelector(".t3plus-w-codex .t3plus-w-big-num").textContent, /%$/);
    assert.ok(home.querySelector(".t3plus-w-codex .t3plus-w-line-projected"), "dashed projection");
    assert.ok(home.querySelector(".t3plus-w-codex .t3plus-w-now"), "now marker");
    assert.ok(home.querySelectorAll(".t3plus-w-usage path[stroke]").length >= 2, "one line per provider");
    assert.equal(home.querySelectorAll("button").length, 0, "nothing duplicates the sidebar");

    await app.actions.setHomeWidgets(false);
    app.watcher.flush();
    assert.equal(doc.getElementById(T3PLUS.homeId), null);
    assert.equal(doc.documentElement.hasAttribute(T3PLUS.homeAttr), false);
  } finally {
    app.stop();
  }
});

// T3's Usage page as app.t3.codes renders it (2026-12-25): a dialog on <body>
// with the metric tabs, and a Limits tab without any chart. `dialog: false` is
// the older full-size page, whose scroll area has no presentation box.
const usagePage = ({ tab, dialog = true }) => {
  const column = `<div class="mx-auto flex w-full flex-col gap-6 max-w-5xl">${tab === "Limits"
    ? `<div class="flex flex-col gap-8">${["Antigravity", "Claude", "Codex"].map((name) => `<section id="${name}"><div><h2><svg></svg>${name}</h2></div>${["Session", "Weekly", { Claude: "Monthly spend", Codex: "Monthly" }[name]].filter(Boolean).map((limit) => `<div class="limit"><div><span>${limit}</span></div><div class="@container/pool min-w-0"><div><button aria-label="A: 5% left"></button></div></div></div>`).join("")}</section>`).join("")}</div>`
    : '<section id="native"><svg role="img" aria-label="Daily processed tokens by provider"></svg></section>'}</div>`;
  const page = `
    <div><nav aria-label="Usage breadcrumb"><h1>Usage</h1></nav>
      ${["Cost", "Tokens", "Limits"].map((t) => `<button data-slot="toggle" aria-pressed="${t === tab}" title="${t} (${t[0]})">${t}</button>`).join("")}
      <button aria-label="Refresh ${tab === "Limits" ? "limits" : "usage"}"></button></div>
    <div role="presentation"><div data-slot="scroll-area-viewport">${dialog ? `<div role="presentation">${column}</div>` : column}</div></div>`;
  const sidebar = '<div data-slot="scroll-area-viewport"><div id="threads"></div></div>';
  return `${sidebar}${dialog ? `<div role="presentation"><div role="dialog" aria-label="Usage">${page}</div></div>` : `<main>${page}</main>`}`;
};
const limitsFeed = (now) => {
  const iso = (ms) => new Date(ms).toISOString();
  const weekly = { label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 20, resetsAt: iso(now.getTime() + 3 * 86400000) };
  return parseHomeFeedText(JSON.stringify({ version: 1, generatedAt: iso(now.getTime()), projects: [], activity: {}, spend: {}, limits: {
    claude: [{ id: "claude", label: "Claude", plan: "Claude Max", windows: [weekly] }],
    codex: { accounts: [{ id: "codex", label: "Codex", plan: "ChatGPT Plus", windows: [weekly] }] },
  } }));
};

for (const dialog of [true, false]) {
  test(`app: T3's Limits tab (${dialog ? "dialog" : "full page"}): each pool's graph is inside its provider's section, above that section's limits`, async () => {
    const dom = createDom("/usage", usagePage({ tab: "Limits", dialog }));
    const doc = dom.window.document;
    const feed = limitsFeed(new Date());
    let loads = 0;
    const { app } = createApp(dom, createFakeChromeStorage(), { homeFeed: { readCache: async () => null, load: async () => { loads += 1; return feed; } } });
    const graphs = () => doc.querySelectorAll(".t3plus-limits-graph");
    const themed = () => doc.querySelectorAll("[data-t3plus-usage-page], [data-t3plus-limits-section], [data-t3plus-limit-card]");
    try {
      await app.start();
      app.watcher.flush();
      await settle();
      app.watcher.flush();
      assert.ok(loads > 0, "the Limits tab reads the feed by itself");
      for (const name of ["Claude", "Codex"]) {
        const section = doc.getElementById(name);
        assert.deepEqual([...section.children].map((el) => el.className), ["", "t3plus-limits-graph", "limit", "limit", "limit"], `${name}: heading, graph, then its limits`);
        assert.equal(section.querySelectorAll(`.t3plus-w-${name.toLowerCase()} .t3plus-w-plot`).length, 1);
        assert.equal(section.getAttribute("data-t3plus-limits-section"), name.toLowerCase());
        assert.deepEqual([...section.querySelectorAll("[data-t3plus-limit-card]")].map((el) => [el.firstElementChild.textContent, el.getAttribute("data-t3plus-limit-card")]),
          [["Session", ""], ["Weekly", ""], [name === "Claude" ? "Monthly spend" : "Monthly", "hidden"]]);
      }
      assert.equal(graphs().length, 2, "no graph for a provider without a pool");
      assert.equal(doc.getElementById("Antigravity").getAttribute("data-t3plus-limits-section"), "antigravity", "still in the theme");
      const page = doc.querySelector('[data-t3plus-usage-page="limits"]');
      assert.match(page.style.getPropertyValue("--t3plus-bar-mask"), /svg/);
      assert.equal(doc.getElementById("threads").childElementCount, 0, "not in the sidebar's scroll area");

      // T3 redraws the page for another tab: that one keeps T3's own layout.
      const swap = (tab) => { doc.body.innerHTML = usagePage({ tab, dialog }); app.watcher.flush(); };
      swap("Tokens");
      assert.equal(graphs().length + themed().length, 0);
      swap("Limits");
      assert.equal(graphs().length, 2, "back on the Limits tab");
      await app.actions.setHomeWidgets(false);
      app.watcher.flush();
      assert.equal(graphs().length, 2, "the page has its own switch, apart from the Usage widgets");
      await app.actions.setUsagePage("limits", false);
      app.watcher.flush();
      assert.equal(graphs().length + themed().length, 0, "T3's page as it was with the switch off");
      assert.equal(doc.querySelectorAll(".limit").length, 8, "T3's own limits stay");
    } finally {
      app.stop();
    }
  });
}

test("app: without a home feed the Limits tab still gets its panels and bars, and no empty graph", async () => {
  const dom = createDom("/usage", usagePage({ tab: "Limits" }));
  const doc = dom.window.document;
  const { app } = createApp(dom, createFakeChromeStorage(), { homeFeed: null });
  try {
    await app.start();
    app.watcher.flush();
    assert.equal(doc.querySelectorAll(".t3plus-limits-graph").length, 0);
    assert.equal(doc.getElementById("Claude").getAttribute("data-t3plus-limits-section"), "claude");
    assert.equal(doc.querySelectorAll('[data-t3plus-limit-card=""]').length, 6);
  } finally {
    app.stop();
    dom.window.close();
  }
});

test("app: the Usage page's charts have their own switch, and T3's chart is back when it is off", async () => {
  const dom = createDom("/usage", usagePage({ tab: "Tokens" }));
  const doc = dom.window.document;
  const { app } = createApp(dom, createFakeChromeStorage(), { homeFeed: null });
  const ours = () => doc.querySelectorAll(".t3plus-usage-dither, [data-t3plus-usage-plot]").length;
  try {
    await app.start();
    app.watcher.flush();
    assert.equal(ours(), 2);
    await app.actions.setUsagePage("charts", false);
    app.watcher.flush();
    assert.equal(ours(), 0);
    await app.actions.setUsagePage("charts", true);
    app.watcher.flush();
    assert.equal(ours(), 2);
  } finally {
    app.stop();
    dom.window.close();
  }
});

test("app: Usage decorations clear when leaving the route and return on in-app navigation", async () => {
  const dom = createDom("/usage", usagePage({ tab: "Limits" }));
  const doc = dom.window.document;
  const feed = limitsFeed(new Date());
  const { app } = createApp(dom, createFakeChromeStorage(), { homeFeed: { readCache: async () => feed, load: async () => feed } });
  try {
    await app.start();
    app.watcher.flush();
    await settle();
    app.watcher.flush();
    assert.equal(doc.querySelectorAll(".t3plus-limits-graph").length, 2);
    dom.window.history.pushState({}, "", "/env1/thread");
    app.watcher.flush();
    assert.equal(doc.querySelectorAll(".t3plus-limits-graph, [data-t3plus-usage-page], [data-t3plus-limits-section]").length, 0);
    dom.window.history.pushState({}, "", "/usage");
    app.watcher.flush();
    assert.equal(doc.querySelectorAll(".t3plus-limits-graph").length, 2);
  } finally {
    app.stop();
    dom.window.close();
  }
});

test("app: no widgets in a normal thread (composer docked at the bottom)", async () => {
  const dom = createDom("/env1/a1", HERO.replace(HERO_CLASS, DOCKED_CLASS));
  const { app } = createApp(dom, undefined, { homeFeed: { readCache: async () => null, load: async () => null } });
  await app.start();
  app.watcher.flush();
  assert.equal(dom.window.document.getElementById(T3PLUS.homeId), null);
  app.stop();
});

test("app: the widgets also mount on older T3's centered hero (items-center)", async () => {
  const dom = createDom("/draft/abc", HERO.replace(HERO_CLASS, OLD_HERO_CLASS));
  const { app } = createApp(dom, undefined, { homeFeed: { readCache: async () => null, load: async () => null } });
  try {
    await app.start();
    app.watcher.flush();
    assert.ok(dom.window.document.getElementById(T3PLUS.homeId));
  } finally {
    app.stop();
  }
});

test("app: moving T3's composer between the new-thread page and a thread is followed at once, not after the throttle", async () => {
  const dom = createDom("/draft/abc", HERO);
  const doc = dom.window.document;
  const { app } = createApp(dom, undefined, { homeFeed: { readCache: async () => null, load: async () => null } });
  const home = () => doc.documentElement.hasAttribute(T3PLUS.homeAttr);
  const microtask = () => new Promise((r) => queueMicrotask(r));
  try {
    await app.start();
    app.watcher.flush();
    assert.equal(home(), true, "hero");
    // The test throttle is 10 s, so only the same-frame path can update these.
    const overlay = doc.querySelector('[data-chat-composer-overlay="true"]');
    overlay.className = DOCKED_CLASS;
    await microtask();
    assert.equal(home(), false, "the overlay's class flips to a thread");
    overlay.className = HERO_CLASS;
    await microtask();
    assert.equal(home(), true, "and back to the new-thread page");
    // T3 can also swap in a new overlay with the route.
    const docked = overlay.cloneNode(true);
    docked.className = "pointer-events-none absolute inset-x-0 bottom-0 z-20";
    overlay.replaceWith(docked);
    await microtask();
    assert.equal(home(), false, "a docked overlay replaces the hero");
    // Other class changes are not watched, and the composer staying put is not urgent.
    doc.querySelector('[data-slot="sidebar-inner"]').classList.add("hovered");
    docked.classList.add("pt-2");
    await microtask();
    assert.equal(home(), false);
  } finally {
    app.stop();
    dom.window.close();
  }
});

test("app: back on the new-thread page, the glow is placed where the composer sits with the home widgets, in the same check", async () => {
  const dom = createDom("/env1/a1", HERO.replace(HERO_CLASS, DOCKED_CLASS));
  const doc = dom.window.document;
  const root = doc.documentElement;
  const rect = (top, height, left = 0, width = 1000) => ({ top, height, left, width, right: left + width, bottom: top + height });
  doc.querySelector('[data-workspace-area="conversation"]').getBoundingClientRect = () => rect(0, 1000);
  // T3 centers the hero composer; the home widgets' top-down layout lifts it.
  doc.querySelector('[data-chat-composer-surface="true"]').getBoundingClientRect = () =>
    root.hasAttribute(T3PLUS.homeAttr) ? rect(200, 100, 200, 600) : rect(450, 100, 200, 600);
  const jobs = [];
  const { app } = createApp(dom, undefined, {
    homeFeed: { readCache: async () => null, load: async () => null },
    backdropRenderer: { update: (job) => jobs.push(job), clear() {} },
  });
  try {
    await app.start();
    app.watcher.flush();
    assert.equal(jobs.at(-1).cy, null, "in a thread the glow sits at the bottom");
    const overlay = doc.querySelector('[data-chat-composer-overlay="true"]');
    overlay.className = HERO_CLASS;
    await new Promise((r) => queueMicrotask(r));
    assert.equal(root.hasAttribute(T3PLUS.homeAttr), true);
    // One placement, already at the lifted composer (200 + 0.9 * 100), never the centered one.
    const hero = jobs.filter((job) => job.cy !== null);
    assert.deepEqual(hero.map((job) => job.cy), [0.29]);
  } finally {
    app.stop();
    dom.window.close();
  }
});

test("app: the widgets are as wide as the composer, but never wider than the room on its narrower side of the pane", async () => {
  const dom = createDom("/draft/abc", HERO);
  const doc = dom.window.document;
  const rect = (left, width) => () => ({ left, width, top: 0, height: 100, right: left + width, bottom: 100 });
  doc.querySelector('[data-workspace-area="conversation"]').getBoundingClientRect = rect(0, 1000);
  const stack = doc.querySelector('[data-chat-composer-stack="true"]');
  const { app } = createApp(dom, undefined, { homeFeed: { readCache: async () => null, load: async () => null } });
  // On the home cards, which read it: never on <html>, where a change restyles the whole page.
  const overlay = doc.querySelector('[data-chat-composer-overlay="true"]');
  const width = () => doc.getElementById(T3PLUS.homeId).style.getPropertyValue("--t3plus-home-width");
  try {
    stack.getBoundingClientRect = rect(200, 600); // centered in the pane
    await app.start();
    app.watcher.flush();
    assert.ok(doc.getElementById(T3PLUS.homeId), "mounted");
    assert.equal(overlay.hasAttribute(T3PLUS.heroAttr), true);
    assert.equal(doc.documentElement.style.getPropertyValue("--t3plus-home-width"), "");
    assert.equal(width(), "600px", "the composer's width");
    stack.getBoundingClientRect = rect(600, 600); // pushed right: 100px to the pane's right edge
    app.watcher.flush();
    assert.equal(width(), "152px", "twice the room on the right, less the margins");
    stack.getBoundingClientRect = rect(950, 600); // center outside the pane
    app.watcher.flush();
    assert.equal(width(), "0px", "never negative");
    // Leaving the new-thread page takes the marker and the variables off the overlay.
    overlay.className = "";
    app.watcher.flush();
    assert.equal(overlay.hasAttribute(T3PLUS.heroAttr), false);
    assert.equal(overlay.style.getPropertyValue("--t3plus-hero-top"), "");
    assert.equal(doc.getElementById(T3PLUS.homeId), null, "the cards leave with the page");
  } finally {
    app.stop();
    dom.window.close();
  }
});

test("Claude pool weights plans: Max ($100) is 5x Pro ($20), so Pro + Max = 600%", () => {
  const withPlans = JSON.parse(JSON.stringify(FEED));
  withPlans.limits.claude = [
    { id: "claudeAgent", label: "Claude", plan: "Claude Pro", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 85, resetsAt: "2026-11-14T10:00:00Z" }] },
    { id: "claude_team", label: "Team", plan: "Claude Max", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 40, resetsAt: "2026-11-17T11:00:00Z" }] },
  ];
  const pool = poolModel(parseHomeFeedText(JSON.stringify(withPlans)), "claude", Date.UTC(2026, 10, 12, 6));
  assert.equal(pool.cap, 600);
  assert.equal(pool.left, 15 + 300);
  assert.deepEqual(pool.refills.map((r) => r.amount), [100], "only resets inside the 3-day window are drawn");
  const week = poolModel(parseHomeFeedText(JSON.stringify(withPlans)), "claude", Date.UTC(2026, 10, 12, 6), { ahead: 7 });
  assert.deepEqual(week.refills.map((r) => r.amount), [100, 500], "a Max reset restores 5x as much");
});

test("pool resets restore full account capacity after the aggregate projection reaches zero", () => {
  const now = Date.UTC(2026, 10, 20, 0);
  const f = parseHomeFeedText(JSON.stringify({
    ...FEED,
    limits: {
      ...FEED.limits,
      claude: [
        { id: "max", label: "Team", plan: "Claude Max", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 70, resetsAt: "2026-11-20T06:00:00Z" }] },
        { id: "pro", label: "Side", plan: "Claude Pro", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 37, resetsAt: "2026-11-20T12:00:00Z" }] },
      ],
    },
    claudeSeries: [[(now - 2 * 3600000) / 1000, 333, 600], [now / 1000, 213, 600]],
  }));
  const pool = poolModel(f, "claude", now, { ahead: 1 });
  assert.deepEqual(pool.refills.map((r) => [r.label, r.amount]), [["Team", 500], ["Side", 100]]);
  assert.equal(pool.projected.find((p) => p.t === now + 6 * 3600000).left, 500, "Max reset restores its full capacity");
  assert.ok(pool.projected.some((p) => p.t === now + 12 * 3600000 && p.left > 0), "Side reset remains in the projection");
});

test("Activity uses the activity source's tokens per day when the feed has them", async () => {
  const { tokenDaily } = await import("../src/homeData.js");
  const f = parseHomeFeedText(JSON.stringify({ ...FEED, aiActivity: { "2026-11-11": [1018102370, { codex: 416198814, claude: 601903556, cursor: 0 }], "2026-11-10": [0, {}], "2026-11-08": [7, {}], "2026-11-07": 7, bad: [5, {}], "2026-11-09": ["x", {}] } }));
  assert.deepEqual([...f.aiActivity.keys()], ["2026-11-11", "2026-11-10", "2026-11-08"]);
  assert.deepEqual(f.aiActivity.get("2026-11-11").providers, { codex: 416198814, claude: 601903556 }, "zero providers dropped");
  assert.deepEqual([...tokenDaily(f)], [
    ["2026-11-11", { threads: 0, runs: 1018102370, providers: { codex: 416198814, claude: 601903556 } }],
    ["2026-11-08", { threads: 0, runs: 7, providers: {} }],
  ], "zero days and malformed entries dropped");
});

test("hover: a T3-style tooltip for heatmap days and chart points, a crosshair, and clean removal", async () => {
  const storage = createFakeChromeStorage();
  const feedJson = { ...FEED, aiActivity: { [dayKey(new Date())]: [900, { codex: 600, claude: 300 }] } };
  const remote = createFakeRemote({ ok: true, status: 200, text: JSON.stringify(feedJson) });
  const homeFeed = (await import("../src/homeData.js")).createHomeFeed({ area: storage.area, fetchRemote: remote });
  const dom = createDom("/draft/abc", HERO);
  const doc = dom.window.document;
  const { app } = createApp(dom, storage, { homeFeed });
  const move = (el) => el.dispatchEvent(new dom.window.MouseEvent("pointermove", { bubbles: true, clientX: 10, clientY: 10 }));
  try {
    await app.start();
    await new Promise((r) => setTimeout(r, 0));
    app.watcher.flush();
    const home = doc.getElementById(T3PLUS.homeId);
    assert.equal(home.querySelectorAll(".t3plus-w-cell[title]").length, 0, "no native title tooltips");

    move(home.querySelector(".t3plus-w-cell[data-today]"));
    const tip = doc.getElementById("t3plus-tip");
    assert.ok(tip && tip.parentElement === doc.body, "one tooltip on <body>");
    assert.ok(tip.hasAttribute("data-open"));
    assert.equal(tip.getAttribute("aria-hidden"), "true");
    assert.deepEqual([...tip.querySelectorAll(".t3plus-tip-row")].map((r) => r.textContent), ["Codex600", "Claude300", "Total900"]);

    move(home.querySelector(".t3plus-w-usage .t3plus-w-plot svg"));
    assert.match(tip.querySelector(".t3plus-tip-total").textContent, /^Total/);
    const marker = home.querySelector(".t3plus-w-usage .t3plus-w-hover");
    assert.ok(marker.hasAttribute("data-on"), "crosshair shown");
    assert.ok(marker.querySelectorAll(".t3plus-w-hover-dot").length >= 2, "a dot per provider");

    move(home.querySelector(".t3plus-w-codex .t3plus-w-plot svg"));
    assert.match(tip.querySelector(".t3plus-tip-row").textContent, /^Left/);
    assert.equal(marker.hasAttribute("data-on"), false, "only one crosshair at a time");

    home.dispatchEvent(new dom.window.MouseEvent("pointerleave"));
    assert.equal(tip.hasAttribute("data-open"), false, "fades out on leave");
  } finally {
    app.stop();
  }
  assert.equal(doc.getElementById("t3plus-tip"), null, "removed when dither-code stops");
});

test("tooltip skips null rows instead of exposing a literal null", () => {
  const dom = createDom("/draft/abc", "");
  const tip = createTooltip(dom.window.document);
  tip.show(
    { x: 40, top: 80, bottom: 100 },
    { label: "2:17 PM", rows: [{ name: "Left", value: "293% of 600" }, { name: null, value: null }, { name: "null", value: "null" }] },
  );
  assert.equal(dom.window.document.getElementById("t3plus-tip").textContent, "2:17 PMLeft293% of 600");
});

test("the glow position changes instantly and the watcher skips its throttle right after a navigation", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../src/styles/content.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /--t3plus-glow-[xy]\s+\d+(?:ms|s)/, "no position tween during navigation");
  assert.match(css, /\.t3plus-home\s*\{[\s\S]*max-width: calc\(100vw - 1rem\)/);
  // Non-inherited, so a change restyles only the element that carries it, not the cards under it.
  for (const name of ["--t3plus-hero-top", "--t3plus-home-width", "--t3plus-home-max-height"]) {
    assert.ok(css.includes(`@property ${name} { syntax: "*"; inherits: false; }`), name);
  }
  assert.match(css, /\.t3plus-w-now-label\s*\{[\s\S]*bottom: calc\(100% - 0\.375rem\)/);
  assert.match(css, /\.t3plus-details-pool \.t3plus-w-pool-head\s*\{[\s\S]*flex-wrap: wrap/);
  const { createDomWatcher } = await import("../src/domWatcher.js");
  const dom = createDom("/", "<div></div>");
  let runs = 0;
  const watcher = createDomWatcher({ win: dom.window, doc: dom.window.document, check: () => (runs += 1), throttleMs: 10_000 });
  watcher.start();
  assert.equal(runs, 1);
  watcher.schedule(); // throttled: waits ~10 s
  dom.window.dispatchEvent(new dom.window.PopStateEvent("popstate")); // a navigation
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(runs, 2, "ran right away after the navigation");
  dom.window.document.body.append(dom.window.document.createElement("p")); // the new route renders
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(runs, 3, "still unthrottled during the burst");
  watcher.stop();
});

test("a free account's monthly window is neither a week nor a session: it adds nothing to the pool", () => {
  const now = Date.UTC(2026, 10, 12, 6);
  const free = { label: "Free", plan: "ChatGPT Free", windows: [{ label: "Monthly", kind: "monthly", durationMins: 43200, usedPercent: 40, resetsAt: "2026-12-01T00:00:00Z" }] };
  const withFree = JSON.parse(JSON.stringify(FEED));
  const before = poolModel(parseHomeFeedText(JSON.stringify(withFree)), "codex", now);
  withFree.limits.codex.accounts.push(free);
  const after = poolModel(parseHomeFeedText(JSON.stringify(withFree)), "codex", now);
  assert.deepEqual([after.cap, after.left, after.session], [before.cap, before.left, before.session]);
});

test("pool resets that land together read as one: two Max weeks an hour apart are +1,000%", async () => {
  const { groupResets } = await import("../src/homeData.js");
  const now = Date.UTC(2026, 11, 3, 22);
  const f = parseHomeFeedText(JSON.stringify({
    ...FEED,
    limits: {
      ...FEED.limits,
      claude: [
        { id: "a", label: "Avery", plan: "Claude Max", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 71, resetsAt: "2026-12-04T17:00:00Z" }] },
        { id: "x", label: "Team", plan: "Claude Max", windows: [{ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 100, resetsAt: "2026-12-04T18:00:00Z" }] },
      ],
    },
  }));
  const pool = poolModel(f, "claude", now);
  assert.equal(pool.cap, 1000);
  assert.equal(pool.left, 145);
  assert.equal(pool.nextRefill.amount, 1000, "both accounts' resets");
  assert.equal(pool.nextRefill.at, Date.UTC(2026, 11, 4, 17));
  assert.equal(pool.nextRefill.until, Date.UTC(2026, 11, 4, 18));
  assert.deepEqual(pool.nextRefill.parts.map((r) => [r.label, r.amount]), [["Avery", 500], ["Team", 500]]);
  assert.deepEqual(pool.resets.map((g) => g.amount), [1000], "one label on the chart");
  assert.equal(pool.refills.length, 2, "the projection still applies each reset at its own time");
  // Resets further apart stay separate.
  const hour = 3600000;
  assert.deepEqual(groupResets([{ at: 0, amount: 1 }, { at: 3 * hour, amount: 2 }, { at: 3 * hour + 1, amount: 4 }]).map((g) => g.amount), [3, 4]);
  assert.deepEqual(groupResets([]), []);
});

test("5-hour sessions: what is left, when it runs out at this session's pace or resets; used-up weeks and sessions not started", async () => {
  const { sessionModel } = await import("../src/homeData.js");
  const hour = 3600000;
  const now = Date.UTC(2026, 11, 3, 23);
  const iso = (t) => new Date(t).toISOString();
  const weekly = (used) => ({ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: used, resetsAt: iso(now + 50 * hour) });
  const session = (used, resetIn) => ({ label: "Session", kind: "session", durationMins: 300, usedPercent: used, resetsAt: resetIn === null ? null : iso(now + resetIn) });
  // Avery: 2h into the session (resets in 3h), 40% used: 20%/h, out in 3h... exactly at the reset, so it lasts.
  // Blair: 1h in (resets in 4h), 50% used: out in 1h, before the reset.
  // Team: its week is used up, so its session does not count.
  // Fresh: no session yet. Pro: no session window.
  const s = sessionModel([
    { label: "Avery", windows: [session(40, 3 * hour), weekly(10)] },
    { label: "Blair", windows: [session(50, 4 * hour), weekly(10)] },
    { label: "Team", windows: [session(0, null), weekly(100)] },
    { label: "Fresh", windows: [session(0, null), weekly(0)] },
    { label: "Pro", windows: [weekly(5)] },
  ], now);
  assert.deepEqual(s.accounts.map((a) => [a.label, a.left, a.out]), [["Avery", 60, false], ["Blair", 50, false], ["Fresh", 100, false]]);
  assert.equal(s.accounts[0].outAt, null, "lasts until its reset");
  assert.equal(s.accounts[1].outAt, now + hour);
  assert.equal(s.accounts[2].resetAt, null, "not started");
  assert.equal(s.next.label, "Blair", "the first to hit its limit");
  assert.deepEqual([s.limited, s.out, s.unlimited], [3, 0, 1]);
  // Every limited account at its limit: when the first comes back.
  const out = sessionModel([
    { label: "A", windows: [session(100, 2 * hour), weekly(30)] },
    { label: "B", windows: [session(100, hour), weekly(30)] },
  ], now);
  assert.equal(out.next, null);
  assert.equal(out.back.label, "B");
  assert.equal(out.back.resetAt, now + hour);
  assert.equal(sessionModel([{ label: "Pro", windows: [weekly(5)] }], now), null, "no session limits, no band");
  // The yellow band: every usable account at its limit at once, until the first is back.
  assert.equal(s.blocked, null, "Pro has no 5-hour limit, and Avery and Fresh have room");
  assert.deepEqual(out.blocked, { from: now, to: now + hour });
  const soon = sessionModel([
    { label: "A", windows: [session(50, 4 * hour), weekly(30)] }, // out in 1h, back in 4h
    { label: "B", windows: [session(100, 2 * hour), weekly(30)] }, // out now, back in 2h
  ], now);
  assert.deepEqual(soon.blocked, { from: now + hour, to: now + 2 * hour });
  const pro = sessionModel([{ label: "B", windows: [session(100, 2 * hour), weekly(30)] }, { label: "Pro", windows: [weekly(5)] }], now);
  assert.equal(pro.blocked, null, "an account without a 5-hour limit keeps the pool open");
});

test("used sessions without a reset timestamp remain visibly exhausted", async () => {
  const { sessionModel } = await import("../src/homeData.js");
  const now = Date.UTC(2026, 11, 25, 20);
  const weekly = { label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: 20, resetsAt: new Date(now + 3 * 86400000).toISOString() };
  const session = { label: "Session", kind: "session", durationMins: 300, usedPercent: 100, resetsAt: null };
  const model = sessionModel([{ label: "Claude", plan: "Claude Max", windows: [session, weekly] }], now);
  assert.equal(model.out, 1);
  assert.equal(model.accounts[0].out, true);
  assert.equal(model.accounts[0].resetAt, null);
});

/** A Home view with one Claude and/or Codex set of accounts, on the page. */
const poolView = ({ claude = [], codex = null, now, variant, series = {} }) => {
  const dom = createDom("/", "");
  const view = createHomeView(dom.window.document, { variant });
  dom.window.document.body.append(view.element);
  const feed = parseHomeFeedText(JSON.stringify({ version: 1, generatedAt: now.toISOString(), projects: [], activity: {}, spend: {}, limits: { claude, codex: codex && { accounts: codex } }, ...series }));
  view.update({ feed, profile: null, now, kind: "claude" });
  return { dom, view };
};
const windowsAt = (now) => {
  const iso = (inHours) => new Date(now.getTime() + inHours * 3600000).toISOString();
  return {
    weekly: (used, inHours = 72) => ({ label: "Weekly", kind: "weekly", durationMins: 10080, usedPercent: used, resetsAt: inHours === null ? null : iso(inHours) }),
    session: (used, inHours) => ({ label: "Session", kind: "session", durationMins: 300, usedPercent: used, resetsAt: inHours === null ? null : iso(inHours) }),
  };
};

test("pool charts zoom by redrawing the visible days, never by stretching the painted chart", async () => {
  const now = new Date(2026, 11, 25, 20);
  const { weekly } = windowsAt(now);
  const { dom, view } = poolView({
    now,
    claude: [{ id: "c", label: "Claude", plan: "Claude Max", windows: [weekly(20)] }],
    series: { claudeSeries: Array.from({ length: 160 }, (_, i) => [now.getTime() / 1000 - (160 - i) * 1800, 480 - i / 2, 500]) },
  });
  const frame = () => new Promise((resolve) => dom.window.requestAnimationFrame(() => resolve()));
  const plot = view.element.querySelector(".t3plus-w-claude .t3plus-w-plot");
  plot.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 72, right: 300, bottom: 72 });
  const axis = () => [...view.element.querySelectorAll(".t3plus-w-claude .t3plus-w-axis span")].map((e) => e.textContent);
  const fire = async (init) => {
    const event = new dom.window.WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: 150, ...init });
    plot.dispatchEvent(event);
    await frame();
    return event.defaultPrevented;
  };
  const nowLabel = () => plot.querySelector(".t3plus-w-now-label");
  assert.equal(axis().length, 7, "the whole week");
  assert.equal(nowLabel().style.left, "50%");
  const week = axis();
  const recordedWeek = plot.querySelector(".t3plus-w-line").getAttribute("d");

  // Plain vertical scrolling zooms the chart too. At the widest bound, scrolling
  // farther out leaves the page's own scroll behavior intact.
  assert.equal(await fire({ deltaY: -80 }), true, "vertical scrolling zooms in");
  assert.equal(await fire({ deltaY: 80, deltaX: 12 }), true, "vertical scrolling zooms back out");
  plot.dispatchEvent(new dom.window.MouseEvent("dblclick", { bubbles: true, cancelable: true }));
  await frame();
  assert.equal(await fire({ ctrlKey: true, deltaY: 100 }), false, "a pinch out at the week reaches the page");
  assert.deepEqual(axis(), week, "the week is the widest view");

  for (let i = 0; i < 40; i += 1) await fire({ ctrlKey: true, deltaY: -100 });
  assert.deepEqual(axis(), ["12 PM", "6 PM", "Sat", "6 AM"], "one day, in hours, around the pointer");
  assert.equal(nowLabel().style.left, "50%", "the time under the pointer stays put");
  assert.notEqual(plot.querySelector(".t3plus-w-line").getAttribute("d"), recordedWeek, "the line is drawn again for the day");
  const xs = [...plot.querySelectorAll(".t3plus-w-plot-svg path")].flatMap((p) => [...p.getAttribute("d").matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1])));
  assert.ok(xs.every((x) => x >= 0 && x <= 300), "nothing is drawn outside the plot");
  assert.equal(plot.querySelector("[style*='scale']"), null, "no stretched layer");
  assert.equal(plot.querySelector(".t3plus-w-plot-svg").parentElement, plot, "the SVG stays in flow: it gives the plot its height");
  assert.equal(plot.querySelector("canvas").parentElement, plot);

  // The tooltip follows the zoom, and the zoom survives the minute repaint.
  plot.dispatchEvent(new dom.window.MouseEvent("pointermove", { bubbles: true, clientX: 150 }));
  assert.match(dom.window.document.querySelector("#t3plus-tip").textContent, /now/);
  assert.equal(await fire({ deltaX: 150 }), true, "sideways scrolling pans");
  assert.equal(nowLabel().style.left, "0%", "half a day later");
  for (let i = 0; i < 40; i += 1) await fire({ deltaX: 300 });
  assert.equal(nowLabel(), null, "panned to the end of the week, past Now");

  plot.dispatchEvent(new dom.window.MouseEvent("dblclick", { bubbles: true, cancelable: true }));
  await frame();
  assert.deepEqual(axis(), week, "double click shows the week again");
});

test("chart view math: bounds, anchoring, clipping and axis labels", async () => {
  const { FULL_VIEW, MIN_SPAN, axisTicks, clipSeries, panView, wheelView, zoomView } = await import("../src/poolChart.js");
  assert.deepEqual(zoomView(FULL_VIEW, 0.5, 0.3), { start: 0, span: 1 });
  assert.equal(zoomView(FULL_VIEW, 1000, 0.5).span, MIN_SPAN);
  const near = zoomView(FULL_VIEW, 2, 0.25);
  assert.ok(Math.abs(near.start + 0.25 * near.span - 0.25) < 1e-9, "the anchor's time does not move");
  assert.equal(panView(near, 99).start, 0.5);
  assert.equal(panView(near, -99).start, 0);
  // Mac pinch deltas are small and many; a Windows wheel notch is one large step.
  const pinch = wheelView(FULL_VIEW, { ctrlKey: true, deltaY: -4 }, 0.5, 300).span;
  const notch = wheelView(FULL_VIEW, { ctrlKey: true, deltaY: -120 }, 0.5, 300).span;
  assert.ok(pinch < 1 && pinch > 0.9);
  assert.ok(notch < 0.75 && notch > 0.5);
  assert.equal(wheelView(FULL_VIEW, { deltaX: 40, deltaY: 0 }, 0.5, 300), null, "nowhere to pan at the week");
  assert.ok(wheelView(near, { shiftKey: true, deltaX: 0, deltaY: 30 }, 0.5, 300).start > near.start, "Shift+wheel pans");

  assert.deepEqual(clipSeries([{ t: 0, left: 0 }, { t: 10, left: 100 }], 2, 5), [{ t: 2, left: 20 }, { t: 5, left: 50 }], "a segment longer than the view");
  assert.deepEqual(clipSeries([{ t: 0, left: 0 }, { t: 10, left: 100 }], 20, 30), []);

  const midnight = new Date(2026, 11, 26).getTime();
  assert.deepEqual(axisTicks(midnight, midnight + 86400000).map((t) => t.text), ["Sat 6 AM", "12 PM", "6 PM"], "a view without a midnight label still names its day");
  for (let days = 1; days <= 7; days += 0.25) assert.ok(axisTicks(midnight + 1, midnight + 1 + days * 86400000).length <= 7);
});

test("pool cards never list session or week limits; one status says when the pool stops or is back", () => {
  const now = new Date(2026, 11, 25, 20);
  const { weekly, session } = windowsAt(now);
  const status = (windows, kind, plan, variant) => {
    const list = windows.map((w, i) => ({ id: `${i}`, label: `A${i}`, plan, windows: w }));
    const { dom, view } = poolView({ now, [kind]: list, variant });
    if (variant) view.update({ feed: null, now, kind }) && view.update({ feed: parseHomeFeedText(JSON.stringify({ version: 1, generatedAt: now.toISOString(), limits: { claude: kind === "claude" ? list : [], codex: kind === "codex" ? { accounts: list } : null } })), now, kind });
    const card = view.element.querySelector(`.t3plus-w-${kind}`);
    assert.equal(card.querySelector(".t3plus-w-limit"), null);
    assert.doesNotMatch(card.textContent, /Session|Week (back|used)/);
    dom.window.close();
    return card.querySelector(variant === "limits" ? ".t3plus-w-pool-status" : ".t3plus-w-aside").textContent.replace(/\s+/g, " ");
  };
  for (const [kind, plan] of [["claude", "Claude Pro"], ["claude", "Claude Max"], ["codex", "ChatGPT Plus"], ["codex", "ChatGPT Business"]]) {
    for (const variant of [undefined, "pool", "limits"]) {
      const of = (...accounts) => status(accounts, kind, plan, variant);
      assert.equal(of([session(35, 1), weekly(20)]), "Lasts the week", plan);
      assert.equal(of([session(100, 1), weekly(20)]), "5h limit · back 9:00 PM", plan);
      assert.equal(of([session(100, null), weekly(20)]), "5h limit reached", plan);
      assert.equal(of([session(50, 4), weekly(20)]), "Hits 5h limit 9:00 PM", plan);
      assert.equal(of([session(0, null), weekly(100, 12)]), "Used up · back Sat 8:00 AM", plan);
      assert.equal(of([session(100, 1), weekly(20)], [session(10, 4), weekly(20)]), "Lasts the week", "one account still has room");
      assert.equal(of([session(100, 2), weekly(20)], [session(100, 1), weekly(20)]), "5h limit · back 9:00 PM", "the first one back");
    }
  }
});

test("a bar's dither fades from solid at its top edge to an even floor", async () => {
  const { ditherFadeMaskUrl } = await import("../src/dither.js");
  const mask = decodeURIComponent(ditherFadeMaskUrl());
  const row = (y) => (mask.match(new RegExp(`M\\d ${y}h1v1h-1z`, "g")) ?? []).length;
  assert.equal(row(0), 8);
  assert.ok(row(16) + row(17) < 8 && row(16) + row(17) > 0);
});

test("heatmap masks: an ordered dither that lights more pixels per level, all of them at the top", async () => {
  const { bayerMaskUrl, HEAT_DENSITY } = await import("../src/dither.js");
  const lit = (density) => (decodeURIComponent(bayerMaskUrl(density)).match(/h1v1h-1z/g) ?? []).length;
  assert.deepEqual(HEAT_DENSITY.map(lit), [16, 22, 36, 50, 64]);
  assert.equal(lit(0), 0);
  assert.match(decodeURIComponent(bayerMaskUrl(0.5)), /shape-rendering="crispEdges"/);
});
