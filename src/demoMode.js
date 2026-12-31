import { SIDEBAR_ROW_PREFIX, T3PLUS, T3_SELECTORS } from "./config.js";
import { createNameBook, fakeCode, fakeCommand, fakeIdentifier, fakeProse, isNeutral, isPlainBranch, projectInitials } from "./demoText.js";

// Screenshot mode: a read-only cover over T3's visible text. Thread titles,
// project names, branches, machine names and message text are swapped for
// believable stand-ins (demoText.js) by rewriting the visible text nodes only.
// T3's data, React state, aria labels and the composer are never touched; each
// swapped node remembers its real text, and turning the mode off puts it back.
// When React updates a node (new message text, a renamed thread), the next
// pass covers the new text. Project letter badges are redrawn with the stand-in
// project's initials through CSS `content` on the <img>, never its src.

const SHOW_TEXT = 4;
/** Words T3 itself puts in a sidebar row; anything else there may be the user's. */
const ROW_WORDS = /^(?:now|just now|working|waiting|queued|starting|connecting|reconnecting|preparing|input|approval|question|done|failed|error|interrupted|stopped|paused|draft|new|unread|snoozed|settled|woke|pinned|\+?\d+\+?|show \d+ more|show (?:more|less))$/i;
/** T3's names for where a thread runs, next to the machine's. */
const CHECKOUT = /\b(?:checkout|worktree)$/i;
const SCHEDULE = /^(daily|weekly|hourly|monthly|every|weekdays|weekends|runs|next|last|paused|at )/i;

export function createDemoMode(doc) {
  const book = createNameBook();
  const memo = new WeakMap(); // text node -> { real, fake }
  const touched = new Set();
  const badges = new Set();
  const badgeCache = new Map(); // img src -> { color } | null
  let active = false;

  function swap(node, make) {
    const value = node.nodeValue ?? "";
    const known = memo.get(node);
    if (known && value === known.fake) return;
    const fake = make(value);
    if (typeof fake !== "string" || fake === value) {
      if (known) memo.delete(node);
      return;
    }
    memo.set(node, { real: value, fake });
    touched.add(node);
    node.nodeValue = fake;
  }

  /** Visible text nodes under `root`, skipping dither-code's own nodes and editable text. */
  function eachText(root, fn) {
    if (!root) return;
    const walker = doc.createTreeWalker(root, SHOW_TEXT);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
    for (const n of nodes) {
      const parent = n.parentElement;
      if (!parent || parent.closest(`[${T3PLUS.ownedAttr}], [contenteditable], .sr-only, script, style, textarea`)) continue;
      if (!n.nodeValue?.trim()) continue;
      fn(n, parent);
    }
  }

  const named = (kind) => (value) => {
    const core = value.trim();
    if (!core || isNeutral(core)) return value;
    return value.replace(core, book.fake(kind, core));
  };
  /** A label already seen elsewhere (a project in the sidebar, say) gets the same stand-in. */
  const knownOr = (fallbackKind) => (value) => {
    const core = value.trim();
    const kind = book.kindOf(core) ?? (book.isFake(core) ? null : fallbackKind);
    return kind ? named(kind)(value) : value;
  };

  function badgeInfo(src) {
    if (badgeCache.has(src)) return badgeCache.get(src);
    let info = null;
    try {
      if (src.startsWith("data:image/svg+xml;base64,")) {
        const svg = atob(src.slice("data:image/svg+xml;base64,".length));
        if (/<text[\s>]/.test(svg)) info = { color: svg.match(/<rect[^>]*fill="([^"]+)"/)?.[1] ?? "#525252" };
      }
    } catch {
      info = null;
    }
    badgeCache.set(src, info);
    return info;
  }
  function coverBadge(img, project) {
    const info = img?.src ? badgeInfo(img.src) : null;
    if (!info) return;
    const letters = projectInitials(project);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${info.color}"/><text x="32" y="32" dy="0.35em" text-anchor="middle" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="26" font-weight="600" fill="#ffffff">${letters}</text></svg>`;
    const value = `url("data:image/svg+xml;base64,${btoa(svg)}")`;
    if (img.style.getPropertyValue("--t3plus-demo-badge") !== value) img.style.setProperty("--t3plus-demo-badge", value);
    if (!img.hasAttribute("data-t3plus-demo-badge")) img.setAttribute("data-t3plus-demo-badge", "");
    badges.add(img);
  }

  /** T3's inline letter badges (an <svg> with a <text>): the stand-in's initials. */
  function coverSvgBadge(container, project) {
    if (!container || !project) return;
    for (const svg of container.querySelectorAll("svg")) {
      // T3 may give each letter its own node: the first gets the initials, the rest go blank.
      let first = true;
      for (const text of svg.querySelectorAll("text")) {
        eachText(text, (n) => {
          const initials = first ? projectInitials(project) : "";
          first = false;
          swap(n, () => initials);
        });
      }
    }
  }

  /**
   * Every sidebar row. T3 has several row shapes and changes them often, so a
   * row is covered by default: any text that is not known to be harmless (a
   * time, a count, a status word, an action button) gets a stand-in, whatever
   * element holds it. What a text is comes from the row's aria-label ("title,
   * project"), not from T3's classes.
   */
  function sidebar(inner) {
    if (!inner) return;
    for (const row of inner.querySelectorAll(T3_SELECTORS.sidebarRow)) {
      const key = row.getAttribute(T3_SELECTORS.sidebarRowAttr) ?? "";
      if (key.startsWith(SIDEBAR_ROW_PREFIX.shelf)) continue; // Working, Snoozed, Settled
      const aria = (row.getAttribute("aria-label") ?? "").trim();
      const thread = Boolean(aria) && row.getAttribute("role") === "button";
      const project = thread && aria.includes(", ") ? aria.slice(aria.lastIndexOf(", ") + 2) : "";
      const bot = row.hasAttribute(T3PLUS.botAttr);
      let shown = "";
      eachText(row, (n, parent) => {
        if (parent.closest("svg")) return; // a badge's letters: coverSvgBadge below
        swap(n, (value) => {
          const core = value.trim();
          if (isNeutral(core) || ROW_WORDS.test(core)) return value;
          const action = parent.closest("button");
          if (action && action !== row) return value;
          if (!thread) return named("project")(value); // a project folder or a thread group
          // The title comes before the project in the label; a cut-off label still opens with it.
          const isTitle = aria === core || aria.startsWith(`${core},`);
          if (isTitle && bot) return value; // Lipp Code shows the bot's own stand-in
          if (isTitle) return named("title")(value);
          if (core === project) return named("project")(value);
          // On the last line, a leading icon means the machine; otherwise it is a branch.
          const kind = book.kindOf(core) ?? (parent.parentElement?.firstElementChild?.tagName?.toLowerCase() === "svg" ? "machine" : "branch");
          return named(kind)(value);
        });
        if (!thread) shown ||= n.nodeValue.trim();
      });
      const name = thread ? (project && !isNeutral(project) ? book.fake("project", project) : "") : shown;
      if (!name) continue;
      const image = [...row.querySelectorAll("img")].find((img) => badgeInfo(img.src));
      coverBadge(image, name);
      coverSvgBadge(row, name);
    }
  }

  function header() {
    const nav = doc.querySelector(`nav${T3_SELECTORS.threadBreadcrumb}`);
    if (!nav) return;
    const items = [...nav.querySelectorAll("li")].filter((li) => li.getAttribute("aria-hidden") !== "true");
    items.forEach((li, index) => {
      if (li.querySelector(`[${T3PLUS.botBreadcrumbAttr}]`)) return;
      const label = li.querySelector('[data-slot="workspace-breadcrumb-text"]');
      eachText(label ?? li, (n) => swap(n, (v) => (v.trim() === "New thread" ? v : named(index === 0 ? "project" : "title")(v))));
      if (index === 0) {
        coverSvgBadge(li, label?.textContent ?? "");
        coverBadge(li.querySelector("img"), label?.textContent ?? "");
      }
    });
  }

  function hero() {
    for (const el of doc.querySelectorAll(`.group\\/draft-hero ${T3_SELECTORS.draftProjectTrigger}, .group\\/draft-hero .font-medium`)) {
      eachText(el, (n) => swap(n, named("project")));
    }
  }

  function popups() {
    for (const popup of doc.querySelectorAll(T3_SELECTORS.tooltipPopup)) {
      const title = popup.querySelector(T3_SELECTORS.hoverCardTitle);
      if (!title) continue; // only T3's thread hover card
      if (!title.hasAttribute(T3PLUS.botHoverAttr)) eachText(title, (n) => swap(n, named("title")));
      eachText(popup, (n) => {
        if (title.contains(n)) return;
        // Known labels keep their stand-in; a lone word with no digits is the machine.
        swap(n, (v) => {
          const core = v.trim();
          if (book.kindOf(core)) return knownOr(null)(v);
          if (isPlainBranch(core)) return v;
          return /^[^\s\d]+$/.test(core) ? named("machine")(v) : v;
        });
      });
    }
  }

  /** T3's run-context control ("Run context: studio-mac, Local checkout"): its label is the machine. */
  function runContexts(root) {
    for (const control of root.querySelectorAll('[data-composer-context-control][aria-label^="Run context"] [data-composer-label], [data-composer-context-control]:not([aria-label]) [data-composer-label]')) {
      eachText(control, (n) => swap(n, (value) => (CHECKOUT.test(value.trim()) ? value : (knownOr("machine")(value)))));
    }
  }

  function details() {
    const card = doc.querySelector(T3_SELECTORS.threadDetailsCard);
    if (!card) return;
    for (const section of card.querySelectorAll("section")) {
      const label = section.getAttribute("aria-label") ?? "";
      if (label === "Workspace") {
        runContexts(section);
      } else if (label === "Automations") {
        eachText(section, (n, parent) => {
          const core = n.nodeValue.trim();
          if (core === "Automations" || SCHEDULE.test(core) || /\d:\d/.test(core) || parent.closest("h2, h3")) return;
          swap(n, named("automation"));
        });
      } else {
        const cut = new Set(); // branch controls whose long name T3 splits in two
        eachText(section, (n, parent) => swap(n, (value) => {
          const core = value.trim();
          const control = parent.closest('[aria-label^="Branch: "]');
          const full = control?.getAttribute("aria-label").slice("Branch: ".length).trim();
          if (full && core !== full && full.includes(core)) {
            // The first half shows the whole stand-in, the other half nothing.
            if (cut.has(control)) return "";
            cut.add(control);
            return book.fake("branch", full);
          }
          // A branch: named by its control, or one word joined like a branch, folder or repository.
          const branch = parent.closest('[aria-label^="Branch"]') || /^[^\s]*[A-Za-z][-_/.][^\s]*$/.test(core);
          return branch && !isNeutral(core) ? knownOr("branch")(value) : knownOr(null)(value);
        }));
      }
    }
  }

  function composer() {
    for (const area of doc.querySelectorAll(T3_SELECTORS.composerOverlay)) {
      runContexts(area);
      eachText(area, (n) => swap(n, knownOr(null)));
    }
  }

  function timeline() {
    const list = doc.querySelector(T3_SELECTORS.messageList);
    if (!list) return;
    for (const row of list.querySelectorAll("[data-timeline-row-id]")) {
      const kind = row.getAttribute("data-timeline-row-kind") ?? "";
      if (kind === "turn-fold" || kind === "work-toggle") continue;
      const role = row.getAttribute("data-message-role");
      if (role === "user") {
        eachText(row, (n, parent) => swap(n, (v) => (parent.closest("pre") ? fakeCode(v) : parent.closest("code") ? fakeIdentifier(v) : fakeProse(v, "user"))));
        continue;
      }
      eachText(row, (n, parent) => {
        swap(n, (v) => {
          if (parent.closest("pre")) return fakeCode(v);
          if (parent.closest("code")) return fakeIdentifier(v);
          if (parent.closest(".chat-markdown")) return fakeProse(v);
          const core = v.trim();
          if (isNeutral(core)) return v;
          if (parent.closest('[data-v2-item-type="command_execution"]')) return fakeCommand(v);
          // File and folder names (file lists, work rows).
          if (!/\s/.test(core)) return /[./_-]/.test(core) || parent.closest(".font-mono") ? fakeIdentifier(v) : v;
          // Longer text in a work row is the agent's own (a tool summary, a search);
          // short phrases elsewhere are T3's labels ("10 changed files", "Open diff").
          if (kind === "work" && core.split(/\s+/).length > 3) return fakeProse(v);
          return v;
        });
      });
    }
  }

  return {
    book,
    get active() {
      return active;
    },
    /** Covers every region. Cheap when nothing changed: covered nodes are skipped. */
    apply({ sidebarInner = null } = {}) {
      active = true;
      sidebar(sidebarInner);
      header();
      hero();
      popups();
      details();
      composer();
      timeline();
    },
    /** Just the hover cards (called before paint when one opens). */
    applyPopups() {
      if (active) popups();
    },
    /** A stand-in for labels dither-code draws itself (profiles, bots). */
    label(kind, real) {
      return book.fake(kind, real);
    },
    restore() {
      active = false;
      for (const node of touched) {
        const known = memo.get(node);
        if (known && node.nodeValue === known.fake) node.nodeValue = known.real;
        memo.delete(node);
      }
      touched.clear();
      for (const img of badges) {
        img.removeAttribute("data-t3plus-demo-badge");
        img.style.removeProperty("--t3plus-demo-badge");
        if (img.getAttribute("style") === "") img.removeAttribute("style");
      }
      badges.clear();
    },
    /** Drops references to nodes T3 removed (keeps the sets small on long sessions). */
    prune() {
      for (const node of touched) if (!node.isConnected) touched.delete(node);
      for (const img of badges) if (!img.isConnected) badges.delete(img);
    },
  };
}
