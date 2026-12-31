import { activeCodex, accountFeed, gravityLimits } from "./activeCodex.js";
import { T3PLUS } from "./config.js";
import { createTooltip } from "./homeTooltip.js";
import { createBuilder } from "./dom.js";
import { createDitherCanvas } from "./ditherChart.js";
import { HEAT_DENSITY, bayerMaskUrl } from "./dither.js";
import { weatherCard } from "./weather.js";
import { statusCard } from "./homeStatus.js";
import { FULL_VIEW, axisTicks, clipSeries, wheelView } from "./poolChart.js";
import { dailyActivity, formatPercent, formatTokens, formatUsd, heatmap, poolModel, profileProjectSet, tokenDaily, tokenSeries } from "./homeData.js";

// Home widgets under T3's new-thread composer: compact cards in a two-column
// grid, exactly as wide as T3's composer.
//   Codex pool / Claude pool  a compact pool chart: what is left
//                             this week, the recorded line, the dashed "as usual"
//                             projection with weekly refills, a red band where
//                             it would run out, and a Now marker.
//   Activity                  an activity graph (AI tokens per day),
//                             20 weeks, with weekday and month labels.
//   Usage                     T3's own usage chart (apps/web/src/components/usage/
//                             UsageProviderChart.tsx): one line per provider with a
//                             12% fill, border gridlines, tiny uppercase axis labels.
//   Weather / Status          the feed's optional weather (weather.js) and
//                             device and service reachability (homeStatus.js),
//                             shown only when the feed carries them.
// Type and color follow T3: text-sm/medium headings, muted secondary text,
// tabular numbers, Codex in --contrast-foreground, Claude in #d97757.
// Plot geometry stays SVG for stable hit-testing; the visible area and line are
// painted by ditherChart.js as a Bayer dither gradient on the same pixel grid
// as the backdrop. The SVG fills remain the fallback when there is no canvas.

const SVG_NS = "http://www.w3.org/2000/svg";

// Lucide icons (ISC), the icon set T3 uses.
const ICONS = {
  activity: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  server: '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><path d="M6 6h.01M6 18h.01"/>',
};

const PROVIDER_COLORS = {
  codex: "var(--contrast-foreground, var(--foreground))",
  claude: "#d97757",
  grok: "color-mix(in oklab, var(--contrast-foreground, var(--foreground)) 72%, var(--background))",
  cursor: "#8b8b8b",
  opencode: "#5b9bbd",
  antigravity: "#8c7bd1",
  pi: "#4d9f8a",
};
const PROVIDER_LABELS = { codex: "Codex", claude: "Claude", grok: "Grok", cursor: "Cursor", opencode: "OpenCode", antigravity: "Antigravity", pi: "Pi" };
/** Pool line colors: blue for Codex, T3's Claude orange for Claude. */
const POOL_COLORS = { codex: "#6f9cf5", claude: "#d97757", antigravity: "#8c7bd1" };
/** An announced Codex reset and all that follows from it: a guess, so never the pool's own color (also in content.css). */
const GUESS_COLOR = "#c084fc";

/** The heatmap's dither masks, one per level, made once. */
const HEAT_MASKS = HEAT_DENSITY.map(bayerMaskUrl);

/** Heatmap length: 20 weeks (the feed carries 140 days). */
export const HEAT_WEEKS = 20;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const fmtDay = (key) => {
  const [, m, d] = key.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
};
const fmtDateTime = (ms) => new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const gainText = (group) => `${group.predicted ? "~" : ""}+${formatPercent(group.amount)}`;

const fmtWhen = (ms, now) => {
  const d = new Date(ms);
  const sameDay = new Date(now).toDateString() === d.toDateString();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return sameDay ? time : `${DAYS[d.getDay()]} ${time}`;
};

/**
 * The home widgets. `variant: "pool"` is a single pool card (Codex or Claude,
 * `model.kind`) for T3's thread details panel, `variant: "limits"` the wide
 * graph of one pool for its section on T3's Limits page (usagePage.js); the
 * default is the home grid.
 */
export function createHomeView(doc, { variant = "home", openUsage = null } = {}) {
  const h = createBuilder(doc);
  const svgEl = (tag, attrs = {}) => {
    const el = doc.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const icon = (name) => {
    const svg = svgEl("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", class: "t3plus-w-icon" });
    svg.innerHTML = ICONS[name];
    return svg;
  };
  const card = (name, title, iconName, aside, body) =>
    h("section", { class: `t3plus-w t3plus-w-${name}`, "aria-label": title }, [
      h("header", { class: "t3plus-w-head" }, [icon(iconName), h("h3", { text: title }), aside ? h("span", { class: "t3plus-w-aside" }, aside) : null]),
      ...[].concat(body),
    ]);
  const empty = (message) => h("p", { class: "t3plus-w-empty", text: message });

  const element =
    variant === "pool"
      ? h("div", { class: "t3plus-details-pool", "data-t3plus-owned": "" })
      : variant === "limits"
        ? h("div", { class: "t3plus-limits-graph", "data-t3plus-owned": "" })
      : h("div", { id: T3PLUS.homeId, class: "t3plus-home", "data-t3plus-owned": "" });
  let signature = "";

  // Hover (a T3-style tooltip and a crosshair on the charts): cards register
  // what to show; one delegated pointer handler on dither-code's own grid drives
  // everything (no listeners on T3's DOM).
  const tip = createTooltip(doc);
  const cellTips = new WeakMap(); // heatmap cell or .t3plus-w-tip-target -> tooltip content
  const plotHovers = new WeakMap(); // chart plot -> (fraction 0..1) => { frac, content, dots: [{ y, color }] }
  const poolViews = new Map(); // kind -> { start, span } (poolChart.js), kept across the minute repaint
  let marked = null;
  let dithers = []; // the current cards' dither canvases
  const ditherCanvas = (series) => {
    const d = createDitherCanvas(doc, series);
    dithers.push(d);
    return d;
  };
  const dither = (series) => ditherCanvas(series).canvas;

  function clearMarker() {
    marked?.querySelector(":scope > .t3plus-w-hover")?.removeAttribute("data-on");
    marked = null;
  }

  function showMarker(plot, hit) {
    let marker = plot.querySelector(":scope > .t3plus-w-hover");
    if (!marker) {
      marker = h("div", { class: "t3plus-w-hover", "aria-hidden": "true" }, [h("span", { class: "t3plus-w-hover-line" })]);
      plot.append(marker);
    }
    marker.style.left = `${(hit.frac * 100).toFixed(2)}%`;
    const dots = [...marker.querySelectorAll(".t3plus-w-hover-dot")];
    hit.dots.forEach((d, i) => {
      const dot = dots[i] ?? marker.appendChild(h("span", { class: "t3plus-w-hover-dot" }));
      dot.style.top = `${(d.y * 100).toFixed(2)}%`;
      dot.style.background = d.color;
    });
    for (const extra of dots.slice(hit.dots.length)) extra.remove();
    if (marked && marked !== plot) clearMarker();
    marker.setAttribute("data-on", "");
    marked = plot;
  }

  function onPointerMove(event) {
    const target = event.target;
    const cell = target?.closest?.(".t3plus-w-cell, .t3plus-w-tip-target");
    if (cell && cellTips.has(cell)) {
      clearMarker();
      const r = cell.getBoundingClientRect();
      tip.show({ x: r.left + r.width / 2, top: r.top, bottom: r.bottom }, cellTips.get(cell));
      return;
    }
    // Crossing the gap between two days keeps the last one's tooltip, so it does not blink.
    if (target?.closest?.(".t3plus-w-heat")) return;
    const plot = target?.closest?.(".t3plus-w-plot");
    const hover = plot && plotHovers.get(plot);
    if (!hover) {
      clearMarker();
      tip.hide();
      return;
    }
    const r = plot.getBoundingClientRect();
    const hit = hover(r.width > 0 ? Math.max(0, Math.min(1, (event.clientX - r.left) / r.width)) : 1, r.width);
    if (!hit) return;
    showMarker(plot, hit);
    tip.show({ x: r.left + hit.frac * r.width, top: r.top, bottom: r.bottom }, hit.content);
  }

  element.addEventListener("pointermove", onPointerMove);
  element.addEventListener("pointerleave", () => {
    clearMarker();
    tip.hide();
  });

  // Scrolling or a pinch (Mac trackpad) zooms around the pointer, from the
  // week in to one day; a sideways or Shift+wheel scroll pans; a double click
  // shows the week again. `draw` paints the chart for the current view, at most
  // once per frame.
  function attachPoolZoom(kind, plot, draw) {
    const win = doc.defaultView;
    let queued = false;
    const show = (view, clientX) => {
      poolViews.set(kind, view);
      if (queued) return;
      queued = true;
      win.requestAnimationFrame(() => {
        queued = false;
        if (!plot.isConnected) return;
        draw();
        // Keep the crosshair and tooltip on what is now under the pointer.
        if (marked === plot) onPointerMove({ target: plot, clientX });
      });
    };
    plot.addEventListener("wheel", (event) => {
      const rect = plot.getBoundingClientRect();
      if (!(rect.width > 0)) return;
      const anchor = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const next = wheelView(poolViews.get(kind) ?? FULL_VIEW, event, anchor, rect.width);
      if (!next) return;
      event.preventDefault();
      show(next, event.clientX);
    }, { passive: false });
    plot.addEventListener("dblclick", (event) => {
      event.preventDefault();
      show(FULL_VIEW, event.clientX);
    });
  }

  /**
   * The card's one status, in its header: when the pool stops, or is back.
   * Every account at its 5-hour limit counts as stopped. Sessions and weeks of
   * single accounts are never listed on the card; the
   * chart's tooltip has them.
   */
  function poolStatus(pool) {
    const when = (ms) => fmtWhen(ms, pool.now);
    const { session, runsOutAt, nextRefill } = pool;
    const blocked = session?.blocked;
    const warn = (text) => h("span", { class: "t3plus-w-warn", text });
    if (pool.left <= 0) return warn(nextRefill ? `Used up · back ${when(nextRefill.at)}` : "Used up");
    if (blocked && blocked.from <= pool.now) return warn(`5h limit · back ${when(blocked.to)}`);
    if (session && !session.unlimited && session.out === session.limited) return warn("5h limit reached");
    if (blocked && !(runsOutAt && runsOutAt < blocked.from)) return warn(`Hits 5h limit ${when(blocked.from)}`);
    if (runsOutAt) return warn(`Runs out ${when(runsOutAt)}`);
    return h("span", { class: "t3plus-w-muted", text: pool.needsReset ? "Lasts if the reset lands" : "Lasts the week" });
  }

  /** Tooltip rows: each account's 5-hour session. */
  function sessionRows(session, now) {
    const when = (ms) => fmtWhen(ms, now);
    return [
      ...session.accounts.map((a) => ({
        name: a.label || "Account",
        value: a.out
          ? `used up${a.resetAt ? ` · back ${when(a.resetAt)}` : ""}`
          : `${formatPercent(a.left)} left${a.outAt ? ` · out ~${when(a.outAt)}` : ""}${a.resetAt ? ` · resets ${when(a.resetAt)}` : ""}`,
      })),
      ...(session.unlimited ? [{ name: "No session limit", value: `${session.unlimited} account${session.unlimited === 1 ? "" : "s"}` }] : []),
    ];
  }

  /** Page readings (pageUsage.js) get old between visits: say so, and open the page that renews them. */
  const OLD_MS = 30 * 60000;
  function readAtNote(feed, kind, now) {
    const at = feed.source === "page" ? feed.readAt[kind] : null;
    if (!at || now.getTime() - at < OLD_MS) return null;
    const label = `As of ${fmtWhen(at, now.getTime())}`;
    if (!openUsage) return h("span", { class: "t3plus-w-muted", text: label });
    const button = h("button", { type: "button", class: "t3plus-w-link", text: label, title: "Open T3's Usage page to update" });
    button.addEventListener("click", openUsage);
    return button;
  }

  /** Before the first reading: one card that opens the page the graphs are read from. */
  function startCard() {
    const button = h("button", { type: "button", class: "t3plus-button t3plus-w-start-button", text: "Show my graphs" });
    button.addEventListener("click", () => openUsage?.());
    return card("start", "Usage graphs", "gauge", null, [
      h("p", { class: "t3plus-w-start-text", text: "See your Codex, Claude and Antigravity limits, activity and spend here. This opens T3's Usage page once to read them." }),
      button,
    ]);
  }

  function gravityCard(feed, now) {
    const accounts = feed?.antigravity ?? [];
    const rows = [];
    for (const account of accounts) {
      for (const w of account.windows) {
        const family = /claude|gpt/i.test(w.label) ? "Claude / GPT" : "Gemini";
        const period = w.kind === "session" ? "5h" : "Weekly";
        const name = [accounts.length > 1 && account.label, family, period].filter(Boolean).join(" · ");
        const left = Math.max(0, Math.min(100, 100 - w.usedPercent));
        const reset = Date.parse(w.resetsAt);
        const when = reset > now.getTime() ? fmtWhen(reset, now.getTime()) : "";
        const bar = h("meter", { min: "0", max: "100", value: String(left), "aria-label": name });
        rows.push(h("div", { class: "lipp-quota", title: when ? `Resets ${when}` : name }, [
          h("span", { text: name }), bar, h("strong", { text: formatPercent(left) }),
        ]));
      }
    }
    if (!rows.length) {
      const refresh = h("button", { class: "t3plus-button", type: "button", text: "Refresh in Usage → Limits" });
      refresh.addEventListener("click", () => openUsage?.());
      rows.push(refresh);
    }
    return card("pool t3plus-w-antigravity", "Antigravity pool", "gauge",
      [feed && readAtNote(feed, "antigravity", now) || h("span", { class: "t3plus-w-muted", text: "Left" })], rows);
  }

  function poolCard(feed, kind, now, detailed = false) {
    if (kind === "antigravity" && (!feed?.antigravity?.length || feed.antigravity.some(a =>
      a.windows.length !== 1 || a.windows[0].kind !== "weekly" || /claude|gpt/i.test(a.windows[0].label)))) {
      return gravityCard(feed, now);
    }
    const title = kind === "codex" ? (feed?.selectedLabel ? `Codex · ${feed.selectedLabel}` : "Codex pool") : `${PROVIDER_LABELS[kind]} pool`;
    // Seven days is the deliberately bounded zoom-out view. A pinch can then
    // focus on any day without making the chart's labels or projection vanish.
    // A new recording has no days behind it yet: the chart starts where it does.
    const first = feed?.source === "page" ? feed[`${kind}Series`]?.[0]?.t ?? now.getTime() : 0;
    const back = Math.min(3.5, Math.max(0.35, ((now.getTime() - first) / 86400000) * 1.05));
    const pool = poolModel(feed, kind, now.getTime(), { back, ahead: 3.5 });
    if (!pool) return card(`pool t3plus-w-${kind}`, title, "gauge", null, [empty(kind === "codex" && feed?.unmatched ? "Open Usage → Limits to refresh the selected account." : feed ? "No limits reported." : "Waiting for the home feed…")]);
    const color = POOL_COLORS[kind];
    const W = 300;
    const H = 72;
    const y = (v) => H - 1 - (Math.max(0, Math.min(pool.cap, v)) / pool.cap) * (H - 8);
    const blocked = pool.session?.blocked ?? null;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", class: "t3plus-w-plot-svg", "data-t3plus-dither-chart": "area", "aria-hidden": "true" });
    svg.style.setProperty("--pool-color", color);
    const labels = h("div", { class: "t3plus-w-plot-labels", "aria-hidden": "true" });
    const axis = h("div", { class: "t3plus-w-axis" });
    const poolDither = ditherCanvas([]);
    // "Weeks used up": where the projection sits at zero.
    const empties = [];
    for (const p of [...pool.projected, { t: Infinity, left: 1 }]) {
      const open = empties.at(-1);
      if (p.left <= 0 && open?.until !== null) empties.push({ from: p.t, until: null });
      else if (p.left > 0 && open?.until === null) open.until = Math.min(p.t, pool.until);
    }
    // The visible times: the whole week, or the part zoomed into.
    let from = pool.from;
    let until = pool.until;
    const frac = (t) => (t - from) / (until - from);

    /** Draws the chart for the current view, at full resolution. */
    function draw() {
      const view = poolViews.get(kind) ?? FULL_VIEW;
      from = pool.from + view.start * (pool.until - pool.from);
      until = from + view.span * (pool.until - pool.from);
      const x = (t) => frac(t) * W;
      const band = (a, b, className) => {
        const start = Math.max(a, from);
        const end = Math.min(b, until);
        if (end <= start) return null;
        return svgEl("rect", { x: x(start).toFixed(1), y: 0, width: Math.max(1, x(end) - x(start)).toFixed(1), height: H, class: className });
      };
      const line = (points) => points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.left).toFixed(1)}`).join("");
      const area = (points) => `${line(points)}L${x(points.at(-1).t).toFixed(1)} ${H}L${x(points[0].t).toFixed(1)} ${H}Z`;
      const recorded = clipSeries(pool.recorded, from, until);
      const announced = pool.resets.find((g) => g.announced);
      const split = announced ? pool.projected.findIndex((p) => p.t >= announced.at) : -1;
      const sure = split < 1 ? pool.projected : [...pool.projected.slice(0, split), { t: announced.at, left: pool.projected[split - 1].left }];
      const projected = clipSeries(sure, from, until);
      const guessed = split < 1 ? [] : clipSeries([{ t: announced.at, left: pool.projected[split].left }, ...pool.projected.slice(split)], from, until);
      const ticks = axisTicks(from, until);
      const nowVisible = pool.now >= from && pool.now <= until;
      const shapes = [
        ...empties.map((e) => band(e.from, e.until, "t3plus-w-band")),
        // The 5-hour limit: yellow where every usable account is (or, at this
        // session's pace, will be) at its 5-hour limit, until the first is back.
        blocked ? band(blocked.from, blocked.to, "t3plus-w-band t3plus-w-band-session") : null,
        svgEl("path", { d: `M0 ${y(pool.cap / 2)}H${W}M0 ${H - 0.5}H${W}${detailed ? ticks.map((tick) => `M${(tick.frac * W).toFixed(1)} 0V${H}`).join("") : ""}`, class: "t3plus-w-grid" }),
      ];
      const series = [];
      const addSeries = (points, suffix, style) => {
        if (points.length < 2) return;
        shapes.push(svgEl("path", { d: area(points), class: `t3plus-w-area${suffix && ` t3plus-w-area${suffix}`}` }));
        shapes.push(svgEl("path", { d: line(points), class: `t3plus-w-line${suffix && ` t3plus-w-line${suffix}`}`, "vector-effect": "non-scaling-stroke" }));
        series.push({ points: points.map((p) => [frac(p.t), y(p.left) / H]), color, ...style });
      };
      addSeries(recorded, "", { fillAlpha: 0.85 });
      addSeries(projected, "-projected", { fillAlpha: 0.4, lineAlpha: 0.8, dashed: true });
      addSeries(guessed, "-guess", { color: GUESS_COLOR, fillAlpha: 0.22, lineAlpha: 0.9, dashed: true });
      if (nowVisible) shapes.push(svgEl("path", { d: `M${x(pool.now).toFixed(1)} 0V${H}`, class: "t3plus-w-now", "vector-effect": "non-scaling-stroke" }));
      if (announced && announced.at >= from && announced.at <= until) shapes.push(svgEl("path", { d: `M${x(announced.at).toFixed(1)} 0V${H}`, class: "t3plus-w-guess-line", "vector-effect": "non-scaling-stroke" }));
      svg.replaceChildren(...shapes.filter(Boolean));

      // A label by an edge hangs inward from its time, so the card never cuts it.
      const label = (t, className, text, title) => {
        const f = frac(t);
        if (f < 0 || f > 1) return null;
        const el = h("span", { class: className, style: `left:${(f * 100).toFixed(2)}%`, text, ...(title ? { title } : {}) });
        if (f < 0.08 || f > 0.92) el.setAttribute("data-edge", f < 0.5 ? "start" : "end");
        return el;
      };
      const blockFrom = blocked ? Math.max(blocked.from, from) : 0;
      const blockTo = blocked ? Math.min(blocked.to, until) : 0;
      labels.replaceChildren(...[
        label(pool.now, "t3plus-w-now-label", "Now"),
        // One label per group of resets that land together (homeData groupResets).
        ...pool.resets.filter((g) => g.announced || g.amount >= pool.cap * 0.04).map((g) => label(g.at, g.predicted ? "t3plus-w-refill t3plus-w-guess" : "t3plus-w-refill", g.announced ? "Predicted" : gainText(g), resetTitle(g))),
        blocked && x(blockTo) - x(blockFrom) >= 12 ? label((blockFrom + blockTo) / 2, "t3plus-w-session-label", "5h") : null,
      ].filter(Boolean));
      axis.replaceChildren(...ticks.map((tick) => h("span", { style: `left:${(tick.frac * 100).toFixed(2)}%`, text: tick.text })));
      poolDither.setSeries(series);
      poolPlot.toggleAttribute("data-zoomed", view.span < 1);
    }
    const poolPlot = h("div", { class: "t3plus-w-plot", role: "img", "aria-label": `${title}: ${formatPercent(pool.left)} left of ${formatPercent(pool.cap)} this week${pool.runsOutAt ? `, runs out ${fmtWhen(pool.runsOutAt, pool.now)} at the usual pace` : ""}${blocked ? `, at the 5-hour limit ${fmtWhen(blocked.from, pool.now)} to ${fmtWhen(blocked.to, pool.now)}` : ""}. Scroll or pinch to zoom in to a day, scroll sideways to pan, double-click for the week` }, [poolDither.canvas, svg, labels]);
    draw();
    attachPoolZoom(kind, poolPlot, draw);
    const points = [...pool.recorded.map((p) => ({ ...p, projected: false })), ...pool.projected.slice(1).map((p) => ({ ...p, projected: true }))];
    const guessFrom = pool.resets.find((g) => g.announced)?.at ?? Infinity;
    const guessAt = (t) => t >= guessFrom;
    plotHovers.set(poolPlot, (at) => {
      const t = from + at * (until - from);
      let best = points[0];
      for (const p of points) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
      if (!best) return null;
      const near = 30 * 60000;
      const group = pool.resets.find((g) => best.t >= g.at - near && best.t <= g.until + near);
      const resets = group?.parts ?? [];
      const when = (ms) => fmtWhen(ms, pool.now);
      const inBlock = blocked && best.t >= blocked.from && best.t < blocked.to;
      // Now: each account's 5-hour session; in the yellow band: until when.
      const sessions = best.t === pool.now && pool.session ? sessionRows(pool.session, pool.now).map((row) => ({ ...row, name: `${row.name}${row.name === "No session limit" ? "" : " 5-hour"}` })) : [];
      return {
        frac: Math.max(0, Math.min(1, frac(best.t))),
        dots: [{ y: y(best.left) / H, color: guessAt(best.t) ? GUESS_COLOR : color }],
        content: {
          label: `${fmtWhen(best.t, pool.now)}${best.t === pool.now ? " · now" : best.projected ? " · projected" : ""}`,
          rows: [
            { name: "Left", value: `${formatPercent(best.left)} of ${formatPercent(pool.cap)}`, color: guessAt(best.t) ? GUESS_COLOR : color },
            ...resets.map((r) => ({ name: `${r.label || "Account"} reset${resets.length > 1 ? ` ${fmtWhen(r.at, pool.now)}` : ""}`, value: `+${formatPercent(r.amount)}` })),
            ...(group?.announced ? [
              { name: `${group.announced.kind || "Codex"} reset, ${group.announced.late ? "running late" : "predicted"}`, value: `${gainText(group)} · ${group.announced.late ? "any time now" : `~${when(group.at)}`}` },
              { name: "Announced for", value: when(group.announced.announcedAt) },
              { name: "Next weekly resets", value: `~${fmtDateTime(group.announced.nextAt)}` },
            ] : []),
            ...(best.projected && best.left <= 0 ? [{ name: "Status", value: "Week used up" }] : []),
            ...(inBlock ? [{ name: "5-hour limit", value: `all at limit · back ${when(blocked.to)}`, color: "var(--warning, #f59e0b)" }] : []),
            ...sessions,
          ],
          total: resets.length > 1 ? { name: "Weekly resets", value: `+${formatPercent(group.amount)}` } : undefined,
        },
      };
    });
    const status = poolStatus(pool);
    const head = h("div", { class: "t3plus-w-pool-head" }, [
      h("span", { class: "t3plus-w-big-num", text: formatPercent(pool.left) }),
      h("span", { class: "t3plus-w-muted", text: `left of ${formatPercent(pool.cap)}` }),
      // The Limits page names the provider above the graph, so its card needs no header row.
      detailed ? h("span", { class: "t3plus-w-pool-status" }, [status]) : null,
      pool.nextRefill ? nextReset(pool, detailed) : null,
    ]);
    if (detailed) return h("div", { class: `t3plus-w-pool t3plus-w-${kind}` }, [head, poolPlot, axis]);
    return card(`pool t3plus-w-${kind}`, title, "gauge", [readAtNote(feed, kind, now) ?? status], [head, poolPlot, axis]);
  }

  /** The header's next reset. A predicted one links to the post that announced it; the wide graph also has room for the weekly reset after it. */
  function nextReset({ nextRefill: next, now }, detailed) {
    const reset = next.announced;
    const when = fmtWhen(next.at, now);
    const time = !next.predicted ? when : reset?.late ? "reset due" : `~${when}`;
    const after = detailed && reset ? `, next weekly ~${new Date(reset.nextAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "";
    const url = next.announced?.url;
    return h(url ? "a" : "span", { class: next.predicted ? "t3plus-w-next t3plus-w-next-guess" : "t3plus-w-next", title: resetTitle(next, "Next weekly reset"), ...(url ? { href: url, target: "_blank", rel: "noopener noreferrer" } : {}) }, [
      // The narrow cards say "Predicted" on the graph only.
      detailed && next.predicted ? h("span", { class: "t3plus-w-guess", text: "Predicted reset" }) : null,
      `${gainText(next)} `,
      h("span", { class: "t3plus-w-muted", text: time + after }),
    ]);
  }

  function resetTitle(group, heading = "Weekly reset") {
    const reset = group.announced;
    if (reset) {
      return [
        reset.late ? `${reset.kind || "Codex"} reset for everyone: running late, any time now` : `${reset.kind || "Codex"} reset for everyone, predicted ~${fmtDateTime(reset.at)}`,
        `Announced for ${fmtDateTime(reset.announcedAt)}`,
        `Every account's next weekly reset, predicted: ~${fmtDateTime(reset.nextAt)}`,
        ...(reset.source ? [`Via ${reset.source}`] : []),
      ].join("\n");
    }
    if (group.parts.length === 1) return `${group.parts[0].label || "Account"}: ${heading.toLowerCase()}`;
    return [`${heading}s`, ...group.parts.map((r) => `${r.label || "Account"} +${formatPercent(r.amount)} ${fmtWhen(r.at, group.at)}`)].join("\n");
  }

  // Fills its card: a weekday column (Mon / Wed / Fri), month labels on top,
  // and one square per day, scaled to the card's width.
  function activityCard(feed, projects, now) {
    if (!feed) return card("activity", "Activity", "activity", null, [empty("Waiting for the home feed…")]);
    // The activity source's numbers (AI tokens per day) when the feed has them; T3 turns otherwise.
    const tokens = feed.aiActivity.size > 0;
    const daily = tokens ? tokenDaily(feed) : dailyActivity(feed, projects);
    const map = heatmap(daily, now, HEAT_WEEKS);
    const unit = tokens ? "tokens" : "turns";
    const amount = (v) => (tokens ? formatTokens(v) : v.toLocaleString("en-US"));
    const grid = h("div", { class: "t3plus-w-heat", role: "img", "aria-label": `Activity: ${amount(map.runs)} ${unit} over the last ${HEAT_WEEKS} weeks` });
    grid.style.setProperty("--weeks", String(HEAT_WEEKS));
    // Each level's dither mask (content.css .t3plus-w-cell::before).
    HEAT_MASKS.forEach((mask, level) => grid.style.setProperty(`--t3plus-heat-mask-${level}`, mask));
    const place = (el, col, row) => {
      el.style.gridColumn = String(col);
      el.style.gridRow = String(row);
      return el;
    };
    for (const [row, label] of [[3, "Mon"], [5, "Wed"], [7, "Fri"]]) grid.append(place(h("span", { class: "t3plus-w-heat-day", text: label }), 1, row));
    let lastMonth = -1;
    let lastLabel = -Infinity;
    map.columns.forEach((column, w) => {
      // The month of the week's last day, so a label sits on the month's first full week.
      const month = Number(column[6].key.slice(5, 7)) - 1;
      if (month !== lastMonth && w - lastLabel >= 3 && w < HEAT_WEEKS - 1) {
        grid.append(place(h("span", { class: "t3plus-w-heat-month", text: MONTHS[month] }), w + 2, 1));
        lastLabel = w;
      }
      lastMonth = month;
      column.forEach((cell, d) => {
        const el = h("span", { class: "t3plus-w-cell", "data-level": String(cell.level) });
        if (cell.future) el.setAttribute("data-future", "");
        if (cell.today) el.setAttribute("data-today", "");
        if (!cell.future) {
          const providers = Object.entries(daily.get(cell.key)?.providers ?? {}).sort((a, b) => b[1] - a[1]);
          cellTips.set(el, {
            label: `${DAYS[new Date(`${cell.key}T12:00:00`).getDay()]}, ${fmtDay(cell.key)}`,
            rows: providers.map(([p, n]) => ({ name: PROVIDER_LABELS[p] ?? p, value: formatTokens(n), color: PROVIDER_COLORS[p] ?? "var(--muted-foreground)" })),
            total: { name: tokens ? "Total" : "Turns", value: cell.runs ? amount(cell.runs) : "No activity" },
          });
        }
        grid.append(place(el, w + 2, d + 2));
      });
    });
    return card("activity", "Activity", "activity", [h("span", { class: "t3plus-w-muted", text: `${amount(map.runs)} ${unit}` })], [grid]);
  }

  function usageCard(feed, now) {
    if (!feed) return card("usage", "Usage", "chart", null, [empty("Waiting for the home feed…")]);
    const { days, series, month } = tokenSeries(feed, now, 14);
    if (!series.length) return card("usage", "Usage", "chart", null, [empty("No usage recorded in the last two weeks.")]);
    const W = 300;
    const H = 72;
    const max = Math.max(1, ...series.flatMap((s) => s.values));
    const step = W / (days.length - 1);
    const y = (v) => H - (v / max) * (H - 6);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", class: "t3plus-w-plot-svg", "data-t3plus-dither-chart": "line", "aria-hidden": "true" });
    svg.append(svgEl("path", { d: `M0 ${y(max)}H${W}M0 ${y(max / 2)}H${W}M0 ${H - 0.5}H${W}`, class: "t3plus-w-grid" }));
    for (const s of series) {
      const line = s.values.map((v, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)} ${y(v).toFixed(1)}`).join("");
      const area = svgEl("path", { d: `${line}L${W} ${H}L0 ${H}Z`, fill: PROVIDER_COLORS[s.provider] ?? "var(--muted-foreground)", "fill-opacity": "0.12" });
      const stroke = svgEl("path", { d: line, fill: "none", stroke: PROVIDER_COLORS[s.provider] ?? "var(--muted-foreground)", "stroke-width": "2", "vector-effect": "non-scaling-stroke" });
      svg.append(area, stroke);
    }
    const legend = Object.entries(month)
      .filter(([, v]) => v.tokens > 0)
      .sort((a, b) => b[1].tokens - a[1].tokens)
      .map(([p, v]) =>
        h("span", { class: "t3plus-w-legend-item", title: `${PROVIDER_LABELS[p] ?? p} this month: ${formatTokens(v.tokens)} tokens, ${formatUsd(v.cost)}` }, [
          h("span", { class: "t3plus-w-legend-dot", style: `background:${PROVIDER_COLORS[p] ?? "var(--muted-foreground)"}` }),
          `${PROVIDER_LABELS[p] ?? p} ${formatTokens(v.tokens)}`,
        ]));
    const totalCost = Object.values(month).reduce((n, v) => n + v.cost, 0);
    const label = (key) => fmtDay(key).toUpperCase();
    // Largest series first, so a smaller one stays visible on top of it.
    const usageDither = dither([...series]
      .sort((a, b) => b.values.reduce((n, v) => n + v, 0) - a.values.reduce((n, v) => n + v, 0))
      .map((s) => ({ points: s.values.map((v, i) => [i / (days.length - 1), y(v) / H]), color: PROVIDER_COLORS[s.provider] ?? "var(--muted-foreground)", fillAlpha: 0.75 })));
    const usagePlot = h("div", { class: "t3plus-w-plot", role: "img", "aria-label": `Tokens per day by provider, last ${days.length} days` }, [usageDither, svg]);
    plotHovers.set(usagePlot, (frac) => {
      const i = Math.round(frac * (days.length - 1));
      const key = days[i];
      const spend = Object.values(feed.spend.get(key) ?? {}).reduce((n, [cost]) => n + cost, 0);
      const total = series.reduce((n, s) => n + s.values[i], 0);
      return {
        frac: i / (days.length - 1),
        dots: series.map((s) => ({ y: y(s.values[i]) / H, color: PROVIDER_COLORS[s.provider] ?? "var(--muted-foreground)" })),
        content: {
          label: `${DAYS[new Date(`${key}T12:00:00`).getDay()]}, ${fmtDay(key)}`,
          rows: [...series].sort((a, b) => b.values[i] - a.values[i]).map((s) => ({ name: PROVIDER_LABELS[s.provider] ?? s.provider, value: formatTokens(s.values[i]), color: PROVIDER_COLORS[s.provider] ?? "var(--muted-foreground)" })),
          total: { name: "Total", value: `${formatTokens(total)} · ${formatUsd(spend)}` },
        },
      };
    });
    return card("usage", "Usage", "chart", [h("span", { class: "t3plus-w-muted", text: `${formatUsd(totalCost)} this month` })], [
      h("div", { class: "t3plus-w-usage-plot" }, [
        h("div", { class: "t3plus-w-yaxis" }, [h("span", { text: formatTokens(max) }), h("span", { text: "0" })]),
        usagePlot,
      ]),
      h("div", { class: "t3plus-w-axis t3plus-w-axis-spread" }, [h("span", { text: label(days[0]) }), h("span", { text: label(days[Math.floor(days.length / 2)]) }), h("span", { text: label(days.at(-1)) })]),
      h("div", { class: "t3plus-w-legend" }, legend),
    ]);
  }

  return {
    element,
    /** @param {{ feed, profile: object | null, now?: Date }} model */
    update(model) {
      const now = model.now ?? new Date();
      let feed = model.predictedResets === false && model.feed ? { ...model.feed, codexReset: null, claudeReset: null } : model.feed;
      if (feed?.source === "page" && feed.codex && variant !== "limits") {
        feed = accountFeed(feed, activeCodex(doc));
      }
      const live = (feed || variant === "pool") && variant !== "limits" ? gravityLimits(doc) : null;
      if (live && (!feed?.readAt?.antigravity || Date.parse(live.checkedAt) >= feed.readAt.antigravity)) {
        feed = { ...feed, antigravity: [live], antigravitySeries: [],
          readAt: { ...feed?.readAt, antigravity: Date.parse(live.checkedAt) || now.getTime() } };
      }
      const minute = Math.floor(now.getTime() / 60000);
      const next = JSON.stringify([feed?.antigravity, feed?.selectedLabel, feed?.codex?.accounts[0]?.instanceId, feed?.generatedAt ?? null, model.profile?.id ?? null, model.kind ?? null, minute, model.predictedResets !== false, feed?.codexReset?.at ?? null, feed?.claudeReset?.at ?? null]);
      if (next === signature) {
        // Same cards: repaint only if the pixel ratio or cell size changed (size: each canvas's ResizeObserver).
        for (const d of dithers) d.refresh();
        return false;
      }
      signature = next;
      tip.hide();
      marked = null;
      for (const d of dithers) d.disconnect();
      dithers = [];
      if (variant === "pool" || variant === "limits") {
        element.replaceChildren(poolCard(feed, model.kind ?? "claude", now, variant === "limits"));
        return true;
      }
      const page = feed?.source === "page";
      if (page && !feed.readAt.codex && !feed.readAt.claude && !feed.readAt.antigravity && !feed.spend.size) {
        element.replaceChildren(startCard());
        return true;
      }
      const projects = feed ? profileProjectSet(feed, model.profile) : new Set();
      const tipTarget = (el, content) => {
        el.classList.add("t3plus-w-tip-target");
        cellTips.set(el, content);
      };
      const ui = { doc, h, card, empty, dither, plotHovers, tip: tipTarget };
      const extras = feed
        ? [
            feed.weather ? weatherCard(ui, feed.weather, now) : null,
            feed.status ? statusCard(ui, feed.status, now) : null,
          ].filter(Boolean)
        : [];
      // A provider that T3's page does not list has no card to fill.
      const pools = ["codex", "claude"].filter((kind) => !page || feed.readAt[kind]);
      if (feed?.antigravity?.length) pools.push("antigravity");
      const days = page && !feed.spend.size ? [] : [activityCard(feed, projects, now), usageCard(feed, now)];
      element.replaceChildren(...pools.map((kind) => poolCard(feed, kind, now)), ...days, ...extras);
      return true;
    },
    /** Removes the tooltip from <body> (dither-code stopped). */
    destroy() {
      for (const d of dithers) d.disconnect();
      dithers = [];
      poolViews.clear();
      tip.remove();
    },
  };
}
