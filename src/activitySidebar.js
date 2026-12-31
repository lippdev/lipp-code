import { createProjectMap } from "./projectMap.js";
import { createConversationHistory } from "./conversationHistory.js";
import { isProfileMember } from "./sidebar.js";
import { STORAGE_KEYS, T3_SELECTORS } from "./config.js";
import { createBuilder, setText } from "./dom.js";
import { createKeyStore } from "./storage.js";
import { activity, projectIndex } from "./projectPresets.js";
import { botTitleLabel, parseRowStatus } from "./bots.js";
import { face } from "./botEditor.js";

const sections = {
  attention: "Esperando você", working: "Trabalhando", pinned: "Fixadas", drafts: "Rascunhos", today: "Hoje", yesterday: "Ontem",
  undated: "Conversas", older: "Mais antigas", snoozed: "Adiadas", saved: "Guardadas",
};
const modes = { focus: "Pendências e trabalho em andamento", activity: "Atividade", map: "Mapa", folders: "Por projeto · Boring Sidebar" };
const icons = {
  focus: "M3 14l3-9h12l3 9v5H3z M3 14h5l2 3h4l2-3h5",
  activity: "m8 6-6 6 6 6 M16 6l6 6-6 6",
  map: "M12 10 6 5m6 5 6-5m-6 8v6M4 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0m12 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M9 11a3 3 0 1 0 6 0 3 3 0 1 0-6 0m1 9a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  draft: "M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z M7 9h10 M7 13h6",
  folders: "M3 6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  bots: "M9 3h6v5H9z M2 16h6v5H2z M16 16h6v5h-6z M12 8v4M5 16v-4h14v4",
  plus: "M12 5v14 M5 12h14",
  chevron: "m9 6 6 6-6 6",
};
const groups = Object.keys(sections);
const normalize = raw => ({
  mode: Object.hasOwn(modes, raw?.mode) ? raw.mode : "activity",
  folded: Array.isArray(raw?.folded) ? groups.filter(g => raw.folded.includes(g)) : [],
});
export const createActivityStore = (area, changed) => createKeyStore(area, changed, STORAGE_KEYS.activityView, normalize);

export function groupOf(item, now) {
  if (item.draft) return "drafts";
  if (["attention", "failed", "waiting"].includes(item.status)) return "attention";
  if (item.status === "working") return "working";
  if (item.settled) return "saved";
  if (item.snoozed) return "snoozed";
  if (item.pinned) return "pinned";
  if (!item.at) return "undated";
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  if (item.at >= day.getTime()) return "today";
  day.setDate(day.getDate() - 1);
  return item.at >= day.getTime() ? "yesterday" : "older";
}

function elapsed(at, now) {
  if (!at) return "";
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (!minutes) return "agora";
  if (minutes < 60) return minutes + "min";
  if (minutes < 1440) {
    const rest = minutes % 60;
    return Math.floor(minutes / 60) + "h" + (rest ? " " + rest + "min" : "");
  }
  return Math.floor(minutes / 1440) + "d";
}

function statusOf(thread, row) {
  const label = row && parseRowStatus(row.ariaLabel, row.title);
  if (label && label !== "idle") return label;
  if (thread?.waiting) return "waiting";
  if (thread?.pendingApproval || thread?.pendingUserInput) return "attention";
  if ((thread?.latestRun?.status ?? thread?.status) === "failed") return "failed";
  if (row?.row.getAttribute("aria-busy") === "true" || ["running", "working", "inProgress"].includes(thread?.latestRun?.status ?? thread?.status)) return "working";
  return "idle";
}

function summarize({ scan, bots, prefs, team, marker, current, botsEnabled, profile }, draftsInView, archive) {
  const index = scan.projectIndex ?? projectIndex(scan);
  const people = team.map(bot => ({ id: bot.id, name: bot.name, thread: bot.thread, shape: bot.shape, color: bot.color }));
  const linked = new Map(team.flatMap((bot, i) => (bot.threads ?? [bot.thread]).filter(Boolean).map((key) => [key, people[i]])));
  for (const bot of bots) {
    if (linked.has(bot.key) || bot.thread.li.hidden) continue;
    const member = { ...prefs[bot.key], id: bot.key, name: bot.titleLabel, thread: bot.key };
    people.push(member);
    linked.set(member.thread, member);
  }
  const items = [];
  const seen = new Set();
  function add(key, thread, project, row) {
    if (seen.has(key)) return;
    seen.add(key);
    const title = thread?.title?.trim() || row?.title || "Nova conversa";
    if (row?.li.hidden && (scan.selectedProjects && !scan.selectedProjects.has(project) ||
      !isProfileMember(profile, key, { thread: row, bot: linked.has(key) }))) return;
    const name = botTitleLabel(title, marker);
    if (name && !linked.has(key) && botsEnabled) {
      const person = { ...prefs[key], id: key, name, thread: key };
      people.push(person);
      linked.set(key, person);
    }
    const bot = linked.get(key);
    const settled = row?.parent === "shelf:settled" || Boolean(thread?.settledAt || thread?.settled);
    const status = settled ? "idle" : statusOf(thread, row);
    if (bot) {
      // A second idle project must not mask a question or an active run elsewhere.
      const rank = ["idle", "done", "working", "waiting", "failed", "attention"];
      if (rank.indexOf(status) > rank.indexOf(bot.status)) bot.status = status;
    }
    const at = activity(thread) || Date.parse(row?.row.querySelector("time[datetime]")?.getAttribute("datetime")) || 0;
    items.push({
      key, title: bot?.name || title, original: name || title, bot, status, at, settled,
      project: index.projects.get(project)?.label || project || "Sem projeto", projectKey: project,
      active: key === current || Boolean(row?.current),
      pinned: index.pinned.has(row) || thread?.pinned, snoozed: row?.parent === "shelf:snoozed" || thread?.snoozed,
    });
  }
  for (const [item, project] of index.rows) add(item.key, index.details.get(item), project, item);
  for (const [thread, project] of index.collapsed) {
    if (!scan.folders.get(project)?.li.hidden) add(thread.environmentId + ":" + thread.id, thread, project);
  }
  for (const thread of archive) {
    const key = thread.environmentId + ":" + thread.id;
    if (seen.has(key)) continue;
    const project = index.resolve(thread.environmentId, thread.projectId, thread.project);
    if (scan.selectedProjects && !scan.selectedProjects.has(project)) continue;
    if (!isProfileMember(profile, key, { thread: { folderKey: project }, bot: linked.has(key) })) continue;
    add(key, thread, project);
  }
  const drafts = new Map();
  for (const row of draftsInView) {
    const key = row.getAttribute(T3_SELECTORS.sidebarRowAttr);
    if (!key || seen.has(key)) continue;
    drafts.set(key, row);
    const title = row.getAttribute("aria-label")?.split(", Unsent draft")[0] || row.textContent.trim() || "Nova conversa";
    items.push({ key, title, draft: true, status: "idle", at: 0, active: row.getAttribute("aria-current") === "page", project: "Rascunho" });
  }
  items.sort((a, b) => b.at - a.at);
  return { people, items, drafts };
}

const stateText = { working: "Trabalhando", failed: "Falha", waiting: "Aguardando", attention: "Precisa de você" };
const glyph = name => {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase() || "··";
};

export function createActivitySidebar(doc, { store, changed, open, bots, member, request }) {
  const h = createBuilder(doc);
  const win = doc.defaultView;
  const tools = h("nav", { id: "lipp-activity-tools", "aria-label": "Visualização da barra lateral", lang: "pt-BR" });
  const panel = h("nav", { id: "lipp-activity", "aria-label": "Conversas por atividade", lang: "pt-BR" });
  const history = createConversationHistory(doc, { request, changed });
  const list = h("div", { class: "la-list" });
  const peopleBar = h("div", { class: "la-people", "aria-label": "Bots da equipe", role: "group" });
  const map = createProjectMap(doc, { changed, row, badge, button, activate });
  const count = h("span", { class: "la-count" });
  let state = normalize();
  let signature, native, timer, unsubscribe, lastCurrent;
  let originals = new Map();
  let priorMode, priorProject = null;
  function icon(key) {
    const span = h("span", { class: "la-icon", "aria-hidden": "true" });
    span.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
    return span;
  }
  function button(label, children, action, attrs = {}) {
    const el = h("button", { type: "button", "aria-label": label, title: label, ...attrs }, children);
    el.addEventListener("click", action);
    return el;
  }
  function update(next) {
    state = next;
    changed();
    store.save(next).catch(() => {
      tools.title = "Não foi possível salvar esta visualização.";
    });
  }
  const tabs = new Map();
  for (const [key, title] of Object.entries(modes)) {
    const tab = button(title, [icon(key), key === "focus" && count], () => update({ ...state, mode: key }));
    tabs.set(key, tab);
    tools.append(tab);
  }
  tools.append(button("Bots", icon("bots"), () => bots(false)), button("Criar bot", icon("plus"), () => bots(true)));

  function badge(item) {
    if (item.bot) return face(doc, item.bot);
    if (item.draft) return icon("draft");
    let hash = 0;
    for (const ch of item.project) hash = (hash * 31 + ch.codePointAt(0)) % 360;
    const el = h("span", { class: "la-project", text: glyph(item.project), "aria-hidden": "true" });
    el.style.setProperty("--la-hue", String(hash));
    return el;
  }
  function activate(item) {
    if (item.draft) originals.get(item.key)?.click();
    else open(item.key);
  }
  function row(item, now, inHistory = false) {
    const title = inHistory && item.original ? item.original : item.title;
    const label = item.settled ? "Guardada" : stateText[item.status];
    const hint = [title, item.project, label, item.at && new Date(item.at).toLocaleString("pt-BR")].filter(Boolean).join(" · ");
    const text = h("span", { class: "la-title", text: title, dir: "auto" });
    const caption = [label, item.project].filter(Boolean).join(" · ");
    const el = button(hint, [badge(item), inHistory
      ? h("span", { class: "la-caption" }, [text, h("small", { text: caption })]) : text,
      h("span", { class: "la-age", text: elapsed(item.at, now) }),
      stateText[item.status] && h("span", { class: "la-signal", "aria-hidden": "true" }),
    ], () => activate(item), {
      class: "la-row", "data-key": item.key, "data-state": item.status, "aria-current": item.active ? "page" : null,
    });
    el.addEventListener("contextmenu", event => {
      const original = originals.get(item.key);
      if (!original?.isConnected) return;
      event.preventDefault();
      original.dispatchEvent(new win.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY, button: 2 }));
    });
    return el;
  }
  function draw({ people, items }, now) {
    const focus = panel.contains(doc.activeElement) && doc.activeElement.dataset;
    const catalog = state.mode !== "focus";
    const filtered = catalog ? history.filter(items) : items;
    if (catalog && history.root.parentElement !== panel) panel.insertBefore(history.root, list.parentElement === panel ? list : null);
    if (!catalog) history.root.remove();
    if (peopleBar.parentElement !== panel) panel.prepend(peopleBar);
    if (list.parentElement !== panel) panel.append(list);
    peopleBar.replaceChildren();
    peopleBar.hidden = !people.length;
    for (const person of people) {
      const live = stateText[person.status];
      const label = person.name + (live ? " · " + live : "");
      peopleBar.append(button(label, [face(doc, person), live && h("span", { class: "la-dot" })],
        () => person.thread ? open(person.thread) : member(person.id),
        { class: "la-person", "data-state": person.status, "data-person": person.id }));
    }
    if (state.mode === "map") {
      list.replaceChildren(...map.render(filtered, now));
    } else {
      map.reset();
      list.replaceChildren(...groupRows(filtered, now));
    }
    if (focus) {
      const key = ["key", "group", "person", "project"].find(k => focus[k]);
      if (key) [...panel.querySelectorAll("button")].find(el => el.dataset[key] === focus[key])?.focus({ preventScroll: true });
    }
  }
  function groupRows(items, now) {
    if (history.filtering) {
      if (items.length) return items.map(item => row(item, now, true));
      return [h("p", { class: "la-empty", text: history.loading ? "Buscando conversas…" : "Nenhuma conversa encontrada." })];
    }
    const chunks = new Map(groups.map(key => [key, []]));
    for (const item of items) chunks.get(groupOf(item, now)).push(item);
    const nodes = [];
    let total = 0;
    for (const [key, list] of chunks) {
      if (!list.length || (state.mode === "focus" && !["attention", "working"].includes(key))) continue;
      total += list.length;
      const folded = state.folded.includes(key);
      const title = button(sections[key], [
        h("span", { text: sections[key] }), h("span", { class: "la-total", text: String(list.length) }), icon("chevron"),
      ], () => update({ ...state, folded: folded ? state.folded.filter(k => k !== key) : [...state.folded, key] }),
      { class: "la-section", "aria-expanded": String(!folded), "data-group": key, "aria-label": sections[key] + " · " + list.length });
      nodes.push(h("section", { class: "la-group" }, [title, ...(folded ? [] : list.map(item => row(item, now)))]));
    }
    if (!total) nodes.push(h("p", { class: "la-empty", text: state.mode === "focus" ? "Nenhuma pendência ou execução agora." :
      history.loading ? "Buscando conversas…" : "Nenhuma conversa nesta seleção." }));
    return nodes;
  }
  function restore() {
    history.sync(false);
    map.reset();
    list.replaceChildren();
    peopleBar.replaceChildren();
    native?.removeAttribute("data-lipp-replaced");
    native = null;
    priorMode = null;
    signature = null;
    originals.clear();
    panel.remove();
    win.clearInterval(timer);
    timer = null;
  }
  return {
    async start() {
      for (const el of doc.querySelectorAll("#lipp-activity, #lipp-activity-tools")) el.remove();
      for (const el of doc.querySelectorAll("[data-lipp-replaced]")) el.removeAttribute("data-lipp-replaced");
      state = await store.load().catch(() => normalize());
      unsubscribe = store.subscribe(next => { state = next; changed(); });
    },
    sync(model) {
      const { slot, scan, inner, privateMode, current } = model;
      const content = inner?.querySelector(T3_SELECTORS.sidebarContent);
      if (!slot || !scan || !content || privateMode) {
        restore();
        tools.remove();
        return false;
      }
      // Keep the native search, title bar and window controls untouched.
      const search = [...inner.querySelectorAll(T3_SELECTORS.sidebarGroup)].find(group =>
        !content.contains(group) && !group.contains(content) && !group.querySelector(T3_SELECTORS.homeLink));
      const anchor = search ?? slot.before;
      if (tools.nextElementSibling !== anchor) anchor.before(tools);
      for (const [key, tab] of tabs) {
        const pressed = String(state.mode === key);
        if (tab.getAttribute("aria-pressed") !== pressed) tab.setAttribute("aria-pressed", pressed);
      }
      if (native !== content && native) restore();
      const data = summarize(model, content.querySelectorAll(T3_SELECTORS.sidebarDraft), history.sync(["activity", "map"].includes(state.mode)));
      setText(count, String(data.items.filter(i => stateText[i.status]).length));
      if (state.mode === "folders") {
        if (native) restore();
        return true;
      }
      const now = Date.now();
      if (current !== lastCurrent) {
        lastCurrent = current;
        const active = data.items.find(i => i.active);
        if (active) state = { ...state, folded: state.folded.filter(k => k !== groupOf(active, now)) };
      }
      originals = new Map(scan.threads.map(item => [item.key, item.row]));
      for (const [key, el] of data.drafts) originals.set(key, el);
      const next = JSON.stringify([state, data, history.signature, map.selection, Math.floor(now / 60000)]);
      if (next !== signature) {
        const viewport = content.closest(T3_SELECTORS.scrollViewport);
        const top = priorMode === state.mode && priorProject === map.selection ? viewport?.scrollTop : 0;
        priorProject = map.selection;
        priorMode = state.mode;
        draw(data, now);
        if (viewport && viewport.scrollTop !== top) viewport.scrollTop = top;
        signature = next;
      }
      if (content.nextElementSibling !== panel) content.after(panel);
      native = content;
      if (!content.hasAttribute("data-lipp-replaced")) content.setAttribute("data-lipp-replaced", "");
      timer ??= win.setInterval(changed, 60000);
      return true;
    },
    stop() {
      restore();
      tools.remove();
      unsubscribe?.();
    },
  };
}
