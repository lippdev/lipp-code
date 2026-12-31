import { createCodexReader, limitInstance } from "./activeCodex.js";
import { STORAGE_KEYS, T3_SELECTORS } from "./config.js";
import { gravityGroup, dayKey, parseHomeFeedText, poolModel } from "./homeData.js";
import { parseAmount } from "./usageRanges.js";
import { RESET_KINDS, expectedSignal, trackReset, weeklyEnds } from "./resetSignal.js";

// The usage graphs without any setup. T3's Usage page shows every number they
// need: each account's percent left and reset time on the Limits tab, and a
// screen-reader table of cost or tokens per day and provider beside the chart.
// dither-code reads those while the page is open, keeps them in this browser, and
// gives the widgets the same shape as the optional home feed (homeData.js).
// It only reads the page: no request, no T3 API, nothing leaves the browser.

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Two readings closer than this are one point on a pool's line, unless what is left changed. */
const SERIES_STEP = 10 * MINUTE;
const SERIES_KEEP = 8 * DAY;
const DAYS_KEEP = 190;
/** T3 lists accounts as each computer answers: a smaller pool than before counts once the page has been open this long. */
const SETTLED_MS = 20000;
/** Points of a pool that was still loading are dropped when the fuller one follows within this time. */
const LOADING_MS = 5 * MINUTE;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const KINDS = ["codex", "claude", "antigravity"];
/** Someone using the page is left alone until it has been still this long. */
const STILL_MS = 1500;
/** T3 adds each computer's numbers as they arrive, which can take a minute: read again until none is left. */
export const READ_DELAYS_MS = [2200, 3000, 5000, 8000, 15000, 30000, 30000, 60000];
/** A full read of the other tabs is repeated on a later visit only after this long. */
export const FULL_READ_MS = 10 * MINUTE;

/** "2d 4h", "3h 59m", "12m" in ms, or null. */
export function parseDuration(text) {
  const match = /^\s*(?:(\d+)d)?\s*(?:(\d+)h)?\s*(?:(\d+)m)?\s*$/.exec(text ?? "");
  if (!match || !match.slice(1).some(Boolean)) return null;
  return Number(match[1] ?? 0) * DAY + Number(match[2] ?? 0) * HOUR + Number(match[3] ?? 0) * MINUTE;
}

/** One limit's label: "Work: 62% left, resets in 2d 4h, 31% of the window left". */
export function parseLimitLabel(label, now) {
  const match = /^(.*): (\d+(?:\.\d+)?)% (left|used)(.*)$/s.exec(label ?? "");
  if (!match) return null;
  const resets = /resets (now|in ([\ddhm ]+))/.exec(match[4]);
  const after = resets ? (resets[1] === "now" ? 0 : parseDuration(resets[2])) : null;
  return { name: match[1].trim(), usedPercent: match[3] === "used" ? Math.min(100, Number(match[2])) : 100 - Math.min(100, Number(match[2])), resetsAt: after === null ? null : new Date(now + after).toISOString() };
}

const WINDOWS = [
  [/^session\b|^5[- ]?h/i, { label: "Session", kind: "session", durationMins: 300 }],
  [/^week/i, { label: "Weekly", kind: "weekly", durationMins: 10080 }],
];

/** The page shows one computer or provider only: its numbers are not the whole pool. */
const isFiltered = (doc) => [...doc.querySelectorAll(T3_SELECTORS.usageFilters)].some((button) => !/^all\b/i.test(button.textContent.trim()));

/** T3 is still waiting for a computer: "2 environments still scanning; totals are partial". */
const isScanning = (doc) => [...doc.querySelectorAll(T3_SELECTORS.usageFilters)].some((button) => /still scanning/i.test(button.textContent));

/**
 * The accounts of T3's Limits tab per provider, or null when it is not shown.
 * T3 keeps an account in the same column in each of its limits.
 */
export function readLimits(doc, now) {
  if (isFiltered(doc)) return null;
  const out = {};
  for (const section of doc.querySelectorAll("section")) {
    const name = section.querySelector("h2")?.textContent.trim().toLowerCase() ?? "";
    const kind = KINDS.find((k) => name.startsWith(k));
    if (!kind || out[kind]) continue;
    const accounts = new Map();
    for (const pool of section.querySelectorAll('[class*="@container/pool"]')) {
      const title = pool.parentElement.firstElementChild?.firstElementChild?.textContent.trim() ?? "";
      const gravity = kind === "antigravity";
      const period = gravity ? title.match(/\b(weekly|session|5[- ]?h)\b/i)?.[0] : title;
      const base = WINDOWS.find(([pattern]) => pattern.test(period ?? ""))?.[1];
      const window = gravity && base ? { ...base, label: title.slice(0, 40) } : base;
      if (!window) continue;
      [...pool.querySelectorAll("button[aria-label]")].forEach((button, index) => {
        const limit = parseLimitLabel(button.getAttribute("aria-label"), now);
        if (!limit) return;
        const column = Number.parseInt(button.style.gridColumn, 10) || index + 1;
        // Never keep an address, should T3 ever name an account by one.
        const label = limit.name && !limit.name.includes("@") ? limit.name.slice(0, 32) : `Account ${column}`;
        if (!accounts.has(column)) accounts.set(column, { id: `${kind}-${column}`, label, plan: "", windows: [] });
        if (kind === "codex") {
          const id = limitInstance(button);
          if (id) accounts.get(column).instanceId = id;
        }
        accounts.get(column).windows.push({ ...window, usedPercent: limit.usedPercent, resetsAt: limit.resetsAt });
      });
    }
    const list = [...accounts].sort(([a], [b]) => a - b).map(([, account]) => account);
    if ((kind === "antigravity" && list.length) || list.some((a) => a.windows.some((w) => w.kind === "weekly"))) out[kind] = list;
  }
  return Object.keys(out).length ? out : null;
}

/** T3 names a day "Sep 30": the latest one that is not in the future. */
function dayOf(text, now) {
  const match = /^([a-z]{3})[a-z]*\.? (\d{1,2})$/i.exec(text.trim());
  const month = match ? MONTHS.indexOf(match[1].toLowerCase()) : -1;
  if (month < 0) return null;
  const today = new Date(now);
  const date = new Date(today.getFullYear(), month, Number(match[2]));
  // A day's grace: the server's date can be ahead of this computer's.
  if (date.getTime() > now + DAY) date.setFullYear(date.getFullYear() - 1);
  return dayKey(date);
}

const providerOf = (heading) => {
  const name = heading.trim().toLowerCase();
  return KINDS.find((k) => name.startsWith(k)) ?? name.replace(/[^a-z0-9]/g, "").slice(0, 24);
};

/** The chart's screen-reader table as { metric: "tokens" | "cost", days: { [day]: { [provider]: amount } } }, or null. */
export function readDays(doc, now) {
  if (isFiltered(doc)) return null;
  for (const table of doc.querySelectorAll("table")) {
    const caption = /^daily (cost|.*tokens) by provider/i.exec(table.caption?.textContent.trim() ?? "");
    if (!caption || !table.tHead?.rows.length) continue;
    const heads = [...table.tHead.rows[0].cells].map((cell) => cell.textContent.trim());
    const days = {};
    for (const row of table.tBodies[0]?.rows ?? []) {
      const day = dayOf(row.cells[0]?.textContent ?? "", now);
      if (!day) continue;
      days[day] = {};
      for (let i = 1; i < heads.length; i += 1) {
        const amount = /^total$/i.test(heads[i]) ? null : parseAmount(row.cells[i]?.textContent);
        if (amount !== null && heads[i]) days[day][providerOf(heads[i])] = amount;
      }
    }
    if (Object.keys(days).length) return { metric: /^cost$/i.test(caption[1]) ? "cost" : "tokens", days };
  }
  return null;
}

const emptyRecord = () => ({ version: 1, limits: {}, series: {}, days: {}, resets: {} });
const isRecord = (value) => value?.version === 1 && value.limits && value.series && value.days;

/** Adds what was read to the record. Days only grow: a computer that is offline today does not erase its past. */
export function mergeReading(record, { limits = null, days = null, settled = true, resets = null }, now) {
  const next = { version: 1, limits: { ...record.limits }, series: { ...record.series }, days: { ...record.days }, resets: { ...(record.resets || {}) } };
  for (const [kind, accounts] of Object.entries(limits ?? {})) {
    if (!settled && accounts.length < (record.limits[kind]?.accounts.length ?? 0)) continue;
    next.limits[kind] = { at: now, accounts };
    next.resets[kind] = trackReset(next.resets[kind], null, weeklyEnds(accounts), now);
    const pool = poolModel(feedOf({ ...emptyRecord(), limits: { [kind]: next.limits[kind] } }, now), kind, now);
    if (!pool) continue;
    const point = [Math.round(now / 1000), pool.left, pool.cap];
    const series = (next.series[kind] ?? []).filter((p) => p[0] * 1000 >= now - SERIES_KEEP && p[0] <= point[0]
      && !(p[2] < point[2] && now - p[0] * 1000 < LOADING_MS));
    const last = series.at(-1);
    if (!last || last[1] !== point[1] || last[2] !== point[2] || point[0] - last[0] >= SERIES_STEP / 1000) series.push(point);
    if (kind === "antigravity") {
      next.series.gravityHistory = {};
      for (const family of ["Gemini", "Claude / GPT"]) {
        const weeks = accounts.flatMap(a => a.windows.filter(w => w.kind === "weekly" && gravityGroup(w) === family));
        if (!weeks.length) continue;
        const cap = weeks.length * 100;
        const left = weeks.reduce((sum, w) => sum + 100 - w.usedPercent, 0);
        const points = (record.series.gravityHistory?.[family] ?? [])
          .filter(p => p.cap === cap && p.t >= now - SERIES_KEEP && p.t <= now).slice(-1999);
        if (points.at(-1)?.left !== left || now - points.at(-1).t >= SERIES_STEP) points.push({ t: now, left, cap });
        next.series.gravityHistory[family] = points;
      }
    }
    if (kind === "codex") {
      // Never reuse pooled history or assign another account's points by column position.
      next.series.byAccount = accounts.map(({ label, windows, instanceId }) => {
        const weekly = windows.find((w) => w.kind === "weekly");
        if (!weekly || accounts.filter((a) => a.label === label).length !== 1) return { label, points: [] };
        const points = (record.series.byAccount?.find((a) => a.label === label && a.instanceId === instanceId)?.points ?? [])
          .filter((p) => p.t >= now - SERIES_KEEP && p.t <= now).slice(-1999);
        const left = 100 - weekly.usedPercent;
        if (points.at(-1)?.left !== left || now - points.at(-1).t >= SERIES_STEP) points.push({ t: now, left, cap: 100 });
        return { label, instanceId, points };
      });
    }
    next.series[kind] = series;
  }
  for (const [day, providers] of Object.entries(days?.days ?? {})) {
    const kept = { ...next.days[day] };
    const amounts = { ...kept[days.metric] };
    for (const [provider, amount] of Object.entries(providers)) amounts[provider] = Math.max(amounts[provider] ?? 0, amount);
    next.days[day] = { ...kept, [days.metric]: amounts };
  }
  // The trackers' answers (resetSignal.js). The limits kept from the last visit are the ones to compare with.
  for (const kind of RESET_KINDS) if (resets?.[kind]) next.resets[kind] = trackReset(next.resets[kind], resets[kind], next.resets[kind]?.before ? null : weeklyEnds(next.limits[kind]?.accounts), now);
  const oldest = dayKey(new Date(now - DAYS_KEEP * DAY));
  for (const day of Object.keys(next.days)) if (day < oldest) delete next.days[day];
  return next;
}

/** A limit whose reset has passed since it was read is full again; its next reset is not known yet. */
const caughtUp = (account, now) => ({
  ...account,
  windows: account.windows.map((w) => (w.resetsAt && Date.parse(w.resetsAt) <= now ? { ...w, usedPercent: 0, resetsAt: null } : w)),
});

/** The record in the home feed's shape, checked like a feed from a server. `readAt`: when each pool was read. */
export function feedOf(record, now) {
  const spend = {};
  const aiActivity = {};
  for (const [day, { tokens = {}, cost = {} }] of Object.entries(record.days)) {
    spend[day] = Object.fromEntries([...new Set([...Object.keys(tokens), ...Object.keys(cost)])].map((p) => [p, [cost[p] ?? 0, tokens[p] ?? 0]]));
    const total = Object.values(tokens).reduce((sum, n) => sum + n, 0);
    if (total > 0) aiActivity[day] = [total, tokens];
  }
  const at = (kind) => record.limits[kind]?.at ?? null;
  const accounts = (kind) => (record.limits[kind]?.accounts ?? []).map((a) => ({ ...caughtUp(a, now), checkedAt: new Date(at(kind)).toISOString() }));
  const feed = parseHomeFeedText(JSON.stringify({
    version: 1,
    generatedAt: new Date(now).toISOString(),
    projects: [],
    activity: {},
    spend,
    aiActivity,
    limits: { antigravity: accounts("antigravity"), claude: accounts("claude"), codex: at("codex") ? { checkedAt: new Date(at("codex")).toISOString(), accounts: accounts("codex") } : null },
    codexSeries: record.series.codex ?? [],
    antigravitySeries: record.series.antigravity ?? [],
    claudeSeries: record.series.claude ?? [],
    codexReset: expectedSignal(record.resets?.codex),
    claudeReset: expectedSignal(record.resets?.claude),
  }));
  feed?.codex?.accounts.forEach((a, i) => {
    const id = record.limits.codex.accounts[i].instanceId;
    if (id) a.instanceId = id;
  });
  return feed && { ...feed, gravityHistory: record.series.gravityHistory, codexHistory: record.series.byAccount ?? [], source: "page", readAt: { codex: at("codex"), claude: at("claude"), antigravity: at("antigravity") } };
}

/** The usage record in extension storage, with the home feed's load() and readCache(). */
export function createPageUsage({ area, now = () => Date.now() }) {
  const key = STORAGE_KEYS.pageUsage;
  const codexReader = createCodexReader(area);
  const read = async () => {
    const value = (await area.get(key))?.[key];
    return isRecord(value) ? value : emptyRecord();
  };
  const load = async () => feedOf(await read(), now());
  let queue = Promise.resolve();
  return {
    codexReader,
    async readCache() {
      await codexReader.restore().catch(() => {});
      return load();
    },
    load,
    /** Saves a reading and returns the new feed. One at a time, each on top of what is stored (other tabs write too). */
    record(readings) {
      const done = queue.then(async () => {
        const t = now();
        const next = [].concat(readings).reduce((record, reading) => mergeReading(record, reading, t), await read());
        await area.set({ [key]: next });
        return feedOf(next, t);
      });
      queue = done.catch(() => {});
      return done;
    },
  };
}

const toggles = (doc) => [...doc.querySelectorAll('button[data-slot="toggle"]')];
const isOn = (button) => button?.getAttribute("aria-pressed") === "true";
const named = (doc, name) => toggles(doc).find((b) => b.textContent.trim().toLowerCase() === name) ?? null;
const METRICS = ["cost", "tokens", "limits"];
const LONGEST = "90 days";

/**
 * Reads all of the Usage page at once: Limits, then 90 days of tokens and of
 * cost, and back to the tab and range that were shown. T3 renders a click in a
 * microtask and microtasks run before the next paint, so nothing is seen (the
 * same way usageRanges.js loads ranges ahead).
 * @returns {Promise<{ readings: object[], complete: boolean }>} complete: every tab was read, with every computer's numbers
 */
export async function readWholePage(doc, now, settled = true) {
  const metric = METRICS.find((name) => isOn(named(doc, name)));
  const readings = [];
  if (!metric) return { readings, complete: false };
  const pick = async (name) => {
    const button = named(doc, name);
    if (!button) return false;
    if (!isOn(button)) button.click();
    for (let i = 0; i < 50 && !isOn(named(doc, name)); i += 1) await null;
    return isOn(named(doc, name));
  };
  let range = null;
  let scanning = false;
  try {
    if (await pick("limits")) {
      const limits = readLimits(doc, now);
      if (limits) readings.push({ limits, settled });
    }
    for (const name of ["tokens", "cost"]) {
      if (!(await pick(name))) continue;
      range ??= toggles(doc).find((b) => isOn(b) && /^(past )?\d+ ?(h|hours|days)$/i.test(b.textContent.trim()))?.textContent.trim().toLowerCase() ?? null;
      if (range) await pick(LONGEST);
      const days = readDays(doc, now);
      if (days) readings.push({ days });
      scanning ||= isScanning(doc);
    }
  } finally {
    if (range) await pick(range);
    await pick(metric);
  }
  return { readings, complete: readings.length === 3 && !scanning };
}

/**
 * Follows T3's Usage page: records the tab that is shown, and once per visit
 * everything else too, when the page has been still since it opened.
 * @param {{ win, doc, store: ReturnType<typeof createPageUsage>, onFeed: (feed) => void,
 *   hold: (work: () => Promise<any>) => Promise<any> }} deps  hold: keeps the dither chart from following the tabs
 */
export function createUsageReader({ win, doc, store, onFeed, hold = (work) => work(), now = () => Date.now() }) {
  let visit = null;
  let lastFull = -Infinity;
  let lastSeen = "";
  let openLimits = false;
  let reading = false;

  const save = (readings) => store.record(readings).then(onFeed, (error) => win.console?.warn?.("Lipp Code: could not save the usage it read", error));

  const isSettled = () => now() - visit.startedAt >= SETTLED_MS;

  /** Switching tabs would lose the reader's place: not while they use the page, have scrolled, or have a popup open. */
  const busy = () => now() - visit.touchedAt < STILL_MS
    || [...doc.querySelectorAll(T3_SELECTORS.scrollViewport)].some((el) => el.scrollTop > 0 && !el.closest(T3_SELECTORS.sidebarInner) && el.querySelector("section, table"))
    || Boolean(doc.querySelector('[class*="@container/pool"] [aria-expanded="true"]'));

  function schedule(attempt, delay = READ_DELAYS_MS[attempt]) {
    if (attempt >= READ_DELAYS_MS.length) return;
    visit.timer = win.setTimeout(async () => {
      const mine = visit;
      if (!mine) return undefined;
      if (doc.visibilityState === "hidden" || busy()) {
        mine.timer = win.setTimeout(() => visit === mine && schedule(attempt, 0), STILL_MS);
        return undefined;
      }
      reading = true;
      const result = await hold(() => readWholePage(doc, now(), isSettled())).catch(() => ({ readings: [], complete: false })).finally(() => { reading = false; });
      if (result.readings.length) save(result.readings);
      if (result.complete) lastFull = now();
      // Once more even when complete: at first T3 may not know yet which computers to ask.
      if (visit === mine && (!result.complete || attempt === 0)) schedule(attempt + 1);
      return undefined;
    }, delay);
  }

  const touch = (event) => {
    if (visit && event.isTrusted) visit.touchedAt = now();
  };

  return {
    /** Each check while the page may be shown. */
    sync(onPage) {
      if (!onPage || !METRICS.some((name) => named(doc, name))) {
        if (visit) {
          win.clearTimeout(visit.timer);
          for (const type of ["pointerdown", "wheel", "keydown"]) doc.removeEventListener(type, touch, true);
          visit = null;
          lastSeen = "";
        }
        return;
      }
      if (reading) return;
      if (!visit) {
        visit = { timer: null, startedAt: now(), touchedAt: -Infinity };
        for (const type of ["pointerdown", "wheel", "keydown"]) doc.addEventListener(type, touch, { capture: true, passive: true });
        if (now() - lastFull > FULL_READ_MS) schedule(0);
      }
      if (openLimits) {
        openLimits = false;
        const limits = named(doc, "limits");
        if (limits && !isOn(limits)) limits.click();
      }
      const t = now();
      const limits = isOn(named(doc, "limits")) ? readLimits(doc, t) : null;
      const days = limits ? null : readDays(doc, t);
      if (!limits && !days) return;
      // Reset times are counted from now, so they are left out of what makes a reading new.
      const seen = `${Math.floor(t / SERIES_STEP)}${isSettled()}${JSON.stringify(limits ?? days, (name, value) => (name === "resetsAt" ? undefined : value))}`;
      if (seen === lastSeen) return;
      lastSeen = seen;
      save([limits ? { limits, settled: isSettled() } : { days }]);
    },
    /** The next time the page shows, open its Limits tab. */
    wantLimits() { openLimits = true; },
    stop() { this.sync(false); },
  };
}
