import { createBuilder, icon, setText } from "./dom.js";

const normalize = text => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Only load the local catalog for Activity and Map. The sidebar
// supplies live status and any remote threads, even if the companion is offline.
export function createConversationHistory(doc, { request, changed }) {
  const win = doc.defaultView;
  const h = createBuilder(doc);
  const search = h("input", { type: "search", placeholder: "Buscar conversa ou projeto", "aria-label": "Buscar conversa ou projeto" });
  const refresh = h("button", { type: "button", title: "Atualizar histórico", "aria-label": "Atualizar histórico" }, icon(doc, "rotate-cw"));
  const status = h("small", { role: "status" });
  const filters = h("div", { class: "la-filters" });
  const root = h("div", { class: "la-history" }, [
    h("div", { class: "la-controls" }, [search, refresh]), filters, status,
  ]);
  const choices = ["Tudo", "Guardadas", "Bots"];
  let mode = 0;
  const buttons = choices.map((label, i) => {
    const button = h("button", { type: "button", text: label });
    button.onclick = () => { mode = i; changed(); };
    filters.append(button);
    return button;
  });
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
      setText(status, "Somente conversas carregadas no T3.");
      return;
    }
    if (refreshNow || !history.length) setText(status, "Atualizando histórico…");
    try {
      const data = await request("history", { refresh: refreshNow });
      if (id !== generation) return;
      // Keep the previous scan visible during a manual refresh, until the replacement is complete.
      if (!preserve || !data.loading) history = data.rows.map(t => ({ ...t, environmentId: data.environmentId }));
      setText(status, data.loading ? `Lendo projetos · ${data.complete} de ${data.total}` :
        data.errors ? `Histórico parcial. Falha em ${data.errors} projeto(s).` : "");
      refresh.disabled = data.loading;
      if (data.loading) timer = win.setTimeout(() => load(false, id, preserve), 900);
    } catch {
      if (id !== generation) return;
      refresh.disabled = false;
      setText(status, "Histórico parcial. Reconecte o serviço local da equipe e atualize.");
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
      const found = items.filter(item => !query || normalize([item.title, item.original, item.project].join(" ")).includes(query));
      const lists = [found, found.filter(item => item.settled), found.filter(item => item.bot)];
      buttons.forEach((button, i) => {
        setText(button, choices[i] + " " + lists[i].length);
        button.setAttribute("aria-pressed", String(i === mode));
      });
      return lists[mode];
    },
  };
}
