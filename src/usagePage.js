import { T3_SELECTORS, T3PLUS } from "./config.js";
import { bayerMaskUrl, ditherFadeMaskUrl } from "./dither.js";
import { createHomeView } from "./homeWidgets.js";

// The Limits tab of T3's Usage page (UsagePage.tsx) in dither-code's dither theme. T3
// opens the page full size or as a dialog. On that tab, each provider is a section: its heading,
// then one card per limit (Session, Weekly, Fable, ...) with a bar per account.
// dither-code puts the pool's wide graph inside the Claude and Codex sections, between
// the heading and those cards, and marks the sections; content.css lays the
// cards out as compact columns under the graph and draws the bars in dither
// pixels. T3's own nodes only ever get attributes and two CSS variables. The Cost
// and Tokens tabs keep T3's layout; only their chart is dithered (usageDither.js).

const POOL_KINDS = ["claude", "codex", "antigravity"];
/** Limits not worth a bar: Claude's own ones for Fable and monthly spend, and a free Codex account's monthly one. */
const HIDDEN_LIMITS = { claude: /^(fable\b|month)/i, codex: /^month/i };
const BAR_MASKS = { "--t3plus-bar-mask": ditherFadeMaskUrl(), "--t3plus-bar-empty-mask": bayerMaskUrl(0.25) };

export function createUsagePage(doc) {
  const graphs = Object.fromEntries(POOL_KINDS.map((kind) => [kind, createHomeView(doc, { variant: "limits" })]));
  let marked = null; // T3's content column, while it is themed
  let markedSections = new Set();
  let markedCards = new Set();
  let withGraphs = true; // false without a home feed: the panels and bars need only T3's own page

  /**
   * The page's content column, from a control of the Limits tab: the tab does not
   * name its scroll area, so this takes the one next to the tab's controls.
   */
  function contentOf(selector) {
    let root = doc.querySelector(selector)?.parentElement ?? null;
    let content = null;
    while (root && root !== doc.body && !(content = root.querySelector(T3_SELECTORS.scrollViewport))) root = root.parentElement;
    if (!content) return null;
    // Base UI may wrap the content in presentation boxes.
    do content = content.firstElementChild;
    while (content?.getAttribute("role") === "presentation");
    return content;
  }

  /** The Limits tab's provider sections; `kind` is null without a pool graph. */
  function sectionsOf(content) {
    const seen = new Set();
    return [...content.querySelectorAll("section")].flatMap((section) => {
      const heading = section.firstElementChild;
      const name = heading?.matches("h2") ? heading : heading?.querySelector("h2");
      if (!name) return [];
      const kind = POOL_KINDS.find((k) => !seen.has(k) && name.textContent.trim().toLowerCase().startsWith(k)) ?? null;
      if (kind) seen.add(kind);
      return [{ section, heading, kind }];
    });
  }

  function unmark(keep = null) {
    if (marked && marked !== keep) {
      marked.removeAttribute(T3PLUS.usagePageAttr);
      for (const name of Object.keys(BAR_MASKS)) marked.style.removeProperty(name);
      marked = null;
    }
  }

  /** `attr` on exactly these elements (element -> value). content.css cannot find them itself: it avoids :has(). */
  function markAll(attr, values = new Map()) {
    for (const el of doc.querySelectorAll(`[${attr}]`)) if (!values.has(el)) el.removeAttribute(attr);
    for (const [el, value] of values) if (el.getAttribute(attr) !== value) el.setAttribute(attr, value);
  }

  function clear() {
    unmark();
    for (const el of markedSections) el.removeAttribute(T3PLUS.limitsSectionAttr);
    for (const el of markedCards) el.removeAttribute(T3PLUS.limitCardAttr);
    markedSections = new Set();
    markedCards = new Set();
    for (const { element } of Object.values(graphs)) element.remove();
  }

  return {
    sync({ enabled, feed, graphs: wanted = true, predictedResets = true }) {
      withGraphs = wanted;
      const content = enabled ? contentOf(T3_SELECTORS.usageLimitsTab) : null;
      if (!content) {
        clear();
        return;
      }
      unmark(content);
      if (!marked) for (const [name, url] of Object.entries(BAR_MASKS)) content.style.setProperty(name, url);
      marked = content;
      if (content.getAttribute(T3PLUS.usagePageAttr) !== "limits") content.setAttribute(T3PLUS.usagePageAttr, "limits");

      const sections = sectionsOf(content);
      const sectionValues = new Map(sections.map(({ section, kind }) => [section, kind ?? ""]));
      markAll(T3PLUS.limitsSectionAttr, sectionValues);
      markedSections = new Set(sectionValues.keys());
      // A limit card: the limit's name and total, then its bars in a container-query box.
      const cards = sections.flatMap(({ section }) => [...section.children].filter((el) => el.querySelector(':scope > [class*="@container/pool"]')));
      const cardValues = new Map(cards.map((el) => [el, ""]));
      for (const { section, kind } of sections) {
        if (!kind) continue;
        const own = cards.filter((el) => el.parentElement === section);
        const hidden = own.filter((el) => HIDDEN_LIMITS[kind]?.test(el.firstElementChild?.firstElementChild?.textContent.trim() ?? ""));
        // Never the whole section: an only limit stays.
        if (hidden.length < own.length) for (const el of hidden) cardValues.set(el, "hidden");
      }
      markAll(T3PLUS.limitCardAttr, cardValues);
      markedCards = new Set(cardValues.keys());
      for (const kind of POOL_KINDS) {
        const { element, update } = graphs[kind];
        const heading = sections.find((s) => s.kind === kind)?.heading;
        if (!heading || !withGraphs || (kind === "antigravity" && !feed?.antigravity?.length)) {
          element.remove();
          continue;
        }
        if (heading.nextElementSibling !== element) heading.after(element);
        update({ feed, kind, predictedResets });
      }
    },
    /** A pool graph is on the page, so the home feed is needed. */
    showsPools: () => POOL_KINDS.some((kind) => graphs[kind].element.isConnected),
    /** The Limits tab shows a Claude or Codex section that is not in the theme yet. */
    needsPools() {
      const content = contentOf(T3_SELECTORS.usageLimitsTab);
      return Boolean(content) && sectionsOf(content).some(({ section, kind }) => withGraphs
        ? kind && graphs[kind].element.parentElement !== section
        : !section.hasAttribute(T3PLUS.limitsSectionAttr));
    },
    /** Puts T3's page back as it was (dither-code stopped). */
    stop() {
      clear();
      for (const graph of Object.values(graphs)) graph.destroy();
    },
  };
}
