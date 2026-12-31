/** Tiny element builder shared by the dither-code UI. `text` sets textContent; true/false toggle boolean attributes. */
export function createBuilder(doc) {
  return function h(tag, attrs = {}, children = []) {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v === null || v === undefined) continue;
      if (k === "text") el.textContent = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const child of [].concat(children)) if (child) el.append(child);
    return el;
  };
}

/** Lucide icons (ISC) used by the details widgets, matching T3's own icons. */
const ICONS = {
  "decision": [["path", { d: "M21 11a9 9 0 0 1-9 9H5l-3 2 1.7-5.2A9 9 0 1 1 21 11ZM12 7v5m0 3h.01" }]],
  "list-checks": [["path", { d: "m3 6 2 2 4-4m-6 12 2 2 4-4M13 6h8m-8 10h8" }]],
  "milestone": [["path", { d: "M5 21V4c5-5 9 5 15 0v11c-6 5-10-5-15 0" }]],
  "game": [["path", { d: "M8 6h8c3 0 4 2 5 7l1 4c0 3-3 4-5 2l-3-3h-4l-3 3c-2 2-5 1-5-2l1-4c1-5 2-7 5-7Zm0 4v4m-2-2h4m5 1h.01m2-2h.01" }]],
  "oss": [["path", { d: "M6 8v8m12-8v2q0 3-3 3h-5q-4 0-4 3" }], ...[[6,5],[6,19],[18,5]].map(([cx,cy]) => ["circle", { cx, cy, r: 2.5 }])],
  "product": [["path", { d: "m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5" }]],
  "plus": [["path", { d: "M5 12h14M12 5v14" }]],
  "sliders": [["path", { d: "M3 5h12m3 0h3M3 12h4m3 0h11M3 19h10m3 0h5M15 3v4M9 10v4m5 3v4" }]],
  "grid": [[3,3],[14,3],[3,14],[14,14]].map(([x,y]) => ["rect", { x, y, width: 7, height: 7, rx: 1.2 }]),
  "list": [["path", { d: "M4 5h.1M4 12h.1M4 19h.1M9 5h11M9 12h11M9 19h11" }]],
  "chevron-left": [["path", { d: "m15 18-6-6 6-6" }]],
  "chevron-right": [["path", { d: "m9 18 6-6-6-6" }]],
  "rotate-cw": [["path", { d: "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" }], ["path", { d: "M21 3v5h-5" }]],
  "ellipsis": [["circle", { cx: "12", cy: "12", r: "1" }], ["circle", { cx: "19", cy: "12", r: "1" }], ["circle", { cx: "5", cy: "12", r: "1" }]],
  "arrow-right": [["path", { d: "M5 12h14" }], ["path", { d: "m12 5 7 7-7 7" }]],
  "check": [["path", { d: "M20 6 9 17l-5-5" }]],
  "book-open": [["path", { d: "M12 7v14" }], ["path", { d: "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" }]],
  "sparkle": [["path", { d: "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" }]],
  "message-square": [["path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" }]],
  "x": [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]],
  "undo-2": [["path", { d: "M9 14 4 9l5-5" }], ["path", { d: "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" }]],
  "mail": [["rect", { width: "20", height: "16", x: "2", y: "4", rx: "2" }], ["path", { d: "m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" }]],
  "external-link": [["path", { d: "M15 3h6v6" }], ["path", { d: "M10 14 21 3" }], ["path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }]],
};
export function icon(doc, name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", class: `t3plus-icon t3plus-icon-${name}` })) svg.setAttribute(k, v);
  for (const [tag, attrs] of ICONS[name]) {
    const child = doc.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, v);
    svg.append(child);
  }
  return svg;
}

let uid = 0;
/** Unique ids for label/aria wiring. */
export const uniqueId = (name) => `t3plus-${name}-${(uid += 1)}`;

/**
 * Sets an attribute to String(value), or removes it for null, undefined or
 * false. Writes only when it changes, so re-running after each DOM check is cheap.
 */
export function syncAttr(el, name, value) {
  if (value === null || value === undefined || value === false) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== String(value)) {
    el.setAttribute(name, String(value));
  }
}

/** Sets textContent only when it differs, so updates do not churn the DOM. */
export function setText(el, value) {
  const next = value ?? "";
  if (el.textContent !== next) el.textContent = next;
}
