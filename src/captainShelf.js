import { T3_SELECTORS as T } from "./config.js";
import { createBuilder, icon, setText, syncAttr } from "./dom.js";
import { captainStatus } from "./captainModel.js";
import { captainPortrait, states } from "./captainPanel.js";

// Work with the fixed search header and the scrollable list as two separate
// slots. All native groups, threads, drag targets and keyboard handlers stay put.
export function createCaptainShelf({ doc, panel, work, snapshot, go, changeView }) {
  const h = createBuilder(doc);
  const control = (label, glyph, press, className = "") => {
    const button = h("button", {
      class: "lipp-s-control " + className, type: "button", title: label, "aria-label": label,
    }, [icon(doc, glyph)]);
    button.onclick = press;
    return button;
  };
  const shortcut = (label, glyph, press, count) => {
    const button = control(label, glyph, press);
    button.append(h("span", { text: label }));
    if (count) button.append(count);
    return button;
  };
  const pending = h("small", { class: "lipp-s-pending" });
  const working = h("small");
  const deliveries = h("small");
  const links = h("nav", { class: "lipp-s-links", "aria-label": "Trabalho" }, [
    shortcut("Precisa de você", "decision", () => work.open("attention"), pending),
    shortcut("Em atividade", "list-checks", () => work.open("running"), working),
    shortcut("Entregas", "milestone", () => work.open("board"), deliveries),
  ]);
  const back = control("Usar visão original", "list", () => changeView("original"), "lipp-s-switch");
  const show = control("Mostrar capitães", "grid", () => changeView("captains"), "lipp-s-switch");
  const grid = h("div", { class: "lipp-s-grid" });
  const shelf = h("section", { class: "lipp-s-shelf", "aria-label": "Capitães" }, [
    h("div", { class: "lipp-s-heading" }, [
      h("span", { text: "Capitães" }),
      control("Definir capitão", "plus", () => panel.pick()),
      control("Gerenciar capitães", "sliders", () => panel.open()),
    ]),
    grid,
  ]);
  const empty = control("Escolher um chat", "plus", () => panel.pick(), "lipp-s-empty");
  empty.append(h("span", { text: "Escolher um chat" }));
  const tiles = new Map();
  const marks = new Map();
  let host = null;
  let input = null;
  let flip = null;
  let sequence = 0;

  function mark(node, attribute, value, seen) {
    seen.add(node);
    marks.set(node, attribute);
    syncAttr(node, attribute, value);
  }
  function unmark(seen) {
    for (const [node, attribute] of marks) {
      if (!seen?.has(node)) {
        node.removeAttribute(attribute);
        marks.delete(node);
      }
    }
  }
  function onSearch() {
    const searching = Boolean(input?.value || input?.getAttribute("aria-expanded") === "true");
    if (shelf.hidden !== searching) shelf.hidden = searching;
  }
  function detach() {
    links.remove();
    shelf.remove();
    flip?.remove();
    flip = null;
    input?.removeEventListener("input", onSearch);
    input = null;
    host = null;
    unmark();
    if (grid.childElementCount) {
      tiles.clear();
      grid.replaceChildren();
    }
  }

  function makeTile(id) {
    const title = h("span", { class: "lipp-s-name" });
    const art = h("span", { class: "lipp-s-art" });
    // Stagger duplicate characters too. Keep the phase stable across status updates.
    art.style.setProperty("--lipp-phase", -(sequence++ * 730 % 8000) + "ms");
    const primary = h("button", { type: "button", class: "lipp-s-open" }, [art, title]);
    const count = h("span");
    const badge = h("button", { type: "button", class: "lipp-s-badge" }, [count, icon(doc, "chevron-right")]);
    const node = h("div", { class: "lipp-s-tile" }, [primary, badge]);
    primary.onclick = (event) => {
      const { groups, captains } = snapshot();
      const captain = captains.find((item) => item.id === id);
      if (!captain || captain.moved || event.altKey) return panel.open(id);
      go(captain.key, groups.get(id));
    };
    node.oncontextmenu = (event) => {
      event.preventDefault();
      panel.open(id, "profile");
    };
    badge.onclick = () => panel.open(id);
    return { node, primary, badge, title, count, art };
  }

  function renderTiles({ captains, groups }, current, animate) {
    const ids = new Set(captains.filter((c) => !c.moved).map((c) => c.id));
    for (const [id, tile] of tiles) if (!ids.has(id)) {
      tile.node.remove();
      tiles.delete(id);
    }
    if (!ids.size) {
      if (!empty.isConnected) grid.append(empty);
      return;
    }
    empty.remove();
    let i = 0;
    for (const captain of captains) {
      if (captain.moved) continue;
      const id = captain.id;
      const group = groups.get(id);
      const status = group ? captainStatus(group) : "idle";
      if (!tiles.has(id)) tiles.set(id, makeTile(id));
      const tile = tiles.get(id);
      if (tile.node !== grid.children[i]) grid.insertBefore(tile.node, grid.children[i] ?? null);
      i++;
      const name = captain.alias || captain.name || "Capitão";
      const count = group?.members.size || 0;
      const label = count ? count + (group.partial ? "+" : "") : "…";
      const hint = [name, captain.alias && captain.name, states[status]].filter(Boolean).join(" · ");
      setText(tile.title, name);
      setText(tile.count, label);
      syncAttr(tile.primary, "aria-current", current === captain.key ? "page" : null);
      syncAttr(tile.primary, "aria-label", "Abrir capitão · " + hint);
      syncAttr(tile.primary, "title", hint);
      const actions = (count ? label + (count === 1 ? " conversa" : " conversas") : "Conversas") + " · " + name;
      syncAttr(tile.badge, "aria-label", actions);
      syncAttr(tile.badge, "title", actions);
      syncAttr(tile.node, "data-status", status);
      const signature = [captain.face, captain.color, animate].join("-");
      if (tile.signature !== signature) {
        tile.signature = signature;
        tile.art.replaceChildren(captainPortrait(doc, captain, { animate }));
      }
    }
  }

  function sections({ groups }, content) {
    const seen = new Set();
    let n = 0;
    for (const group of groups.values()) {
      const tint = ["sky", "gold", "lilac", "mint"][n++ % 4];
      for (const header of group.headers) {
        if (!content.contains(header)) continue;
        const label = header.querySelector(T.groupLabel);
        if (label) mark(label, "data-lipp-section", tint, seen);
      }
      for (const { row } of group.members.values()) {
        if (!row?.matches(T.sidebarOutline) || !content.contains(row)) continue;
        // Outline rows put the title first. Numeric and emoji titles have no dir attribute.
        const [top, bottom] = row.children;
        if (top?.matches("div") && bottom?.matches("div:last-child")) {
          mark(row, "data-lipp-inline", "", seen);
        }
      }
    }
    for (const header of content.querySelectorAll(T.sidebarSection)) {
      mark(header, "data-lipp-shelf-label", "", seen);
    }
    unmark(seen);
  }

  function sync(view, state, current, animate) {
    const inner = [...doc.querySelectorAll(T.sidebarInner)].find((el) =>
      el.querySelector(T.sidebarContent) && (el.querySelector(T.sidebarSearch) || el.querySelector(T.sidebarRow)));
    const content = inner?.querySelector(T.sidebarContent);
    if (!content || inner.querySelector(T.settingsSectionLink)) {
      if (host) detach();
      return false;
    }
    if (host && host !== content) detach();
    host = content;
    const fixed = inner.querySelector(T.sidebarSearch)?.closest(T.sidebarGroup) ??
      [...inner.querySelectorAll(T.sidebarGroup)].find((el) => !content.contains(el) && !el.closest("[inert]"));
    const search = fixed?.querySelector(T.sidebarSearch);
    let row = search || [...(fixed?.children ?? [])].find((child) => child.matches("div"));
    while (row && row.parentElement !== fixed) row = row.parentElement;
    if (row === links || row === flip) row = null;
    const enabled = view === "captains";
    const action = enabled ? back : show;
    if (flip !== action) {
      flip?.remove();
      flip = action;
    }
    if (row?.matches("div")) {
      if (action.parentElement !== row) row.append(action);
    } else if (action.parentElement !== content) content.prepend(action);
    if (input !== search || !enabled) {
      input?.removeEventListener("input", onSearch);
      input = enabled ? search : null;
      input?.addEventListener("input", onSearch);
    }
    if (!enabled) {
      links.remove();
      shelf.remove();
      unmark();
      return false;
    }
    onSearch();
    if (fixed && links.parentElement !== fixed) fixed.prepend(links);
    if (shelf.parentElement !== content) {
      if (action.parentElement === content) action.after(shelf);
      else content.prepend(shelf);
    }
    const { attention, reviews, running, openCount } = state.queues;
    setText(pending, String(attention.length + reviews.length || ""));
    setText(working, String(running.length || ""));
    setText(deliveries, String(openCount || ""));
    renderTiles(state, current, animate);
    sections(state, content);
    return true;
  }
  return { sync, detach };
}
