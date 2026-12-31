import { createBuilder, icon, setText } from "./dom.js";

const normalize = text => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Only load the local catalog for Activity and Map. The sidebar
// supplies live status and any remote threads, even if the companion is offline.
export function createConversationHistory(doc, { request, changed }) {
  const win = doc.defaultView;
  const h = createBuilder(doc);
  const search = h("input", { type: "search", placeholder: "Buscar", "aria-label": "Buscar conversa ou projeto" });
  const refresh = h("button", { type: "button", title: "Atualizar histórico", "aria-label": "Atualizar histórico" }, icon(doc, "rotate-cw"));
  const toggle = h("button", {
    class: "la-filter-toggle", type: "button", title: "Filtros", "aria-label": "Filtros", "aria-expanded": "false",
  }, icon(doc, "list-filter"));
  const filters = h("div", { class: "la-filters", hidden: true, role: "group", "aria-label": "Filtrar conversas" });
  const root = h("div", { class: "la-history" }, [
    h("div", { class: "la-controls" }, [icon(doc, "search"), search, toggle]), filters,
  ]);
  function expand(show) {
    filters.hidden = !show;
    toggle.setAttribute("aria-expanded", String(show));
  }
  toggle.onclick = () => expand(filters.hidden);
  const choices = ["Tudo", "Guardadas", "Bots"];
  let mode = 0;
  const buttons = choices.map((label, i) => {
    const button = h("button", { type: "button", text: label });
    button.onclick = () => { mode = i; changed(); };
    filters.append(button);
    return button;
  });
  filters.append(refresh);
  let active = false;
  let generation = 0;
  let timer;
  let history = [];
  search.oninput = () => changed();
  search.onkeydown = e => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.isComposing) root.parentElement?.querySelector(".la-row")?.click();
  };
  async function load(refreshNow = false, id = ++generation, preserve = refreshNow) {
    refresh.disabled = true;
    if (!request) {
      refresh.hidden = true;
      return;
    }
    try {
      const data = await request({ refresh: refreshNow });
      if (id !== generation) return;
      // Keep the previous scan visible during a manual refresh, until the replacement is complete.
      if (!preserve || !data.loading) history = data.rows.map(t => ({ ...t, environmentId: data.environmentId }));
      refresh.disabled = data.loading;
      if (data.loading) timer = win.setTimeout(() => load(false, id, preserve), 900);
    } catch {
      if (id !== generation) return;
      refresh.disabled = false;
    }
    changed();
  }
  refresh.onclick = () => load(true);
  return {
    sync(visible) {
      if (visible !== active) {
        active = visible;
        if (visible) load();
        else {
          win.clearTimeout(timer);
          generation++;
          search.value = "";
          mode = 0;
          expand(false);
          history = [];
          root.remove();
        }
      }
      return history;
    },
    root,
    get signature() { return [mode, search.value, refresh.disabled]; },
    get filtering() { return Boolean(mode || search.value.trim()); },
    get loading() { return Boolean(request && refresh.disabled); },
    filter(items) {
      const query = normalize(search.value.trim());
      const found = items.filter(item => !query || normalize([item.title, item.project].join(" ")).includes(query));
      toggle.toggleAttribute("data-filtered", mode !== 0);
      toggle.title = mode ? "Filtro · " + choices[mode] : "Filtros";
      const lists = [found, found.filter(item => item.settled), found.filter(item => item.bot)];
      buttons.forEach((button, i) => {
        setText(button, choices[i] + " " + lists[i].length);
        button.setAttribute("aria-pressed", String(i === mode));
      });
      return lists[mode];
    },
  };
}
