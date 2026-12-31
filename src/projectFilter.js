import { createBuilder, setText } from "./dom.js";
import { DAY, filterProjects, normalizePresets, projectIndex, quickFilters, selection } from "./projectPresets.js";

const paths = {
  filter: "M3 5h18M6 12h12M9 19h6",
  down: "m6 9 6 6 6-6",
  check: "m4 12 5 5L20 6",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M6 18 18 6",
  edit: "m14 6 4 4M4 20l4-1L21 6l-4-4L4 15z",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  folder: "M3 6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  back: "M20 12H4m7-7-7 7 7 7",
};
const searchKey = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function createProjectFilter(doc, { store, changed, privateMode }) {
  const h = createBuilder(doc);
  const win = doc.defaultView;
  const icon = name => {
    const span = h("span", { class: "lp-icon", "aria-hidden": "true" });
    span.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
    return span;
  };
  function button(label, children, action, cls = "") {
    const node = h("button", { type: "button", class: cls, "aria-label": label, title: label }, children);
    node.addEventListener("click", action);
    return node;
  }
  const text = (value, cls = "lp-name") => h("span", { text: value, class: cls });
  const caption = text("Projetos");
  const trigger = button("Filtrar projetos", [icon("filter"), caption, icon("down")], open, "lp-trigger");
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-expanded", "false");
  const clear = button("Mostrar todos os projetos", icon("close"), () => activate("all"), "lp-clear");
  const strip = h("div", { class: "lp-strip" }, [trigger, clear]);
  const note = h("div", { class: "lp-note", role: "status", hidden: true });
  const element = h("div", { id: "lipp-project-filter", lang: "pt-BR", "data-t3plus-owned": "" }, [strip, note]);
  const dialog = h("dialog", { id: "lipp-presets", lang: "pt-BR", "aria-label": "Filtrar projetos", "data-t3plus-owned": "" });
  const error = h("p", { class: "lp-error", role: "alert", hidden: true });
  let state = normalizePresets();
  let scan = null;
  let index;
  let timer;
  let unsubscribe;
  let saving = false;
  const nameOf = id => quickFilters.get(id) || state.presets.find(p => p.id === id)?.name;
  function paint() {
    const all = state.active === "all";
    const label = all ? "Projetos" : nameOf(state.active);
    setText(caption, label);
    const title = "Filtrar projetos · " + nameOf(state.active);
    if (trigger.title !== title) {
      trigger.title = title;
      trigger.setAttribute("aria-label", title);
    }
    strip.toggleAttribute("data-active", !all);
    if (clear.hidden !== all) clear.hidden = all;
  }
  function close() {
    if (!dialog.isConnected) return;
    if (dialog.open && dialog.close) dialog.close();
    dialog.remove();
    dialog.removeAttribute("open");
    win.removeEventListener("resize", position);
    trigger.setAttribute("aria-expanded", "false");
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
  }
  function fail(message) {
    error.hidden = false;
    setText(error, message);
  }
  async function commit(next) {
    if (saving) return;
    saving = true;
    try {
      state = await store.save(next);
      paint();
      close();
      changed();
    } catch {
      if (!dialog.isConnected) open();
      fail("Não foi possível salvar. Tente novamente.");
    } finally { saving = false; }
  }
  function activate(id) {
    if (id === state.active) close();
    else commit({ ...state, active: id });
  }
  function position() {
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(344, win.innerWidth - 20);
    dialog.style.width = width + "px";
    dialog.style.left = Math.max(10, Math.min(rect.left, win.innerWidth - width - 10)) + "px";
    dialog.style.top = Math.max(10, Math.min(rect.bottom + 5, win.innerHeight - dialog.offsetHeight - 10)) + "px";
  }
  function page(title, body, footer, back = false) {
    error.hidden = true;
    dialog.replaceChildren(h("div", { class: "lp-head" }, [
      back && button("Voltar", icon("back"), menu), h("strong", { text: title }),
      button("Fechar filtros", icon("close"), close),
    ]), body, error, footer);
    position();
  }
  function open() {
    if (!scan || privateMode()) return;
    index = projectIndex(scan);
    doc.body.append(dialog);
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute("open", "");
    trigger.setAttribute("aria-expanded", "true");
    win.addEventListener("resize", position);
    menu();
  }
  dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
  dialog.addEventListener("click", e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  });
  dialog.addEventListener("keydown", e => {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); close(); }
  });
  function menu() {
    const list = h("div", { class: "lp-scroll" });
    const now = Date.now();
    function option(id, symbol, count, preset) {
      const name = nameOf(id);
      const current = state.active === id;
      const choose = button(name, [icon(symbol), text(name), text(String(count), "lp-count"), current && icon("check")], () => activate(id), "lp-option");
      if (id === "3d" || id === "7d") choose.title = `Projetos com atividade nas últimas ${id === "3d" ? 72 : 168} horas`;
      choose.setAttribute("aria-pressed", String(current));
      list.append(h("div", { class: "lp-line" }, [choose, preset && button("Editar " + name, icon("edit"), () => edit(preset))]));
    }
    for (const id of quickFilters.keys()) {
      const keys = selection(index, { ...state, active: id }, now);
      option(id, id === "all" ? "filter" : "clock", keys?.size ?? index.projects.size);
    }
    if (index.projects.size <= 1) list.append(h("p", { class: "lp-hint", text: "Para ver mais projetos, escolha todos no filtro do T3." }));
    list.append(h("div", { class: "lp-caption", text: "Meus presets" }));
    for (const preset of state.presets) option(preset.id, "folder", preset.projects.filter(k => index.projects.has(k)).length, preset);
    if (!state.presets.length) list.append(h("p", { class: "lp-hint", text: "Agrupe projetos de trabalho, pessoais ou de um cliente." }));
    page("Filtrar projetos", list, h("div", { class: "lp-foot" }, [
      button("Novo preset", [icon("plus"), "Novo preset"], () => edit(), "lp-new"),
    ]));
    list.querySelector('[aria-pressed="true"]')?.focus();
  }
  function edit(preset) {
    const selected = new Set(preset?.projects);
    const name = h("input", { placeholder: "Ex. Trabalho ou Pessoais", "aria-label": "Nome do preset", maxlength: "48", autocomplete: "off" });
    name.value = preset?.name ?? "";
    const search = h("input", { type: "search", "aria-label": "Buscar projetos", placeholder: "Buscar projetos…" });
    const count = text("", "lp-count");
    const list = h("div", { class: "lp-scroll lp-projects" });
    const options = new Map(index.projects);
    for (const key of selected) if (!options.has(key)) options.set(key, { key, label: key, absent: true });
    const entries = [...options.values()].sort((a,b) => a.label.localeCompare(b.label, "pt-BR", { numeric: true }));
    const empty = h("p", { class: "lp-hint", text: "Nenhum projeto encontrado." });
    const save = button("Salvar e aplicar", "Salvar e aplicar", () => {
      const value = name.value.trim();
      if (state.presets.some(p => p.id !== preset?.id && searchKey(p.name) === searchKey(value))) {
        fail("Já existe um preset com esse nome.");
        name.focus();
        return;
      }
      const id = preset?.id ?? Array.from(win.crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join("-");
      const next = { id, name: value, projects: [...selected] };
      commit({ active: id, presets: preset ? state.presets.map(p => p.id === id ? next : p) : [...state.presets, next] });
    }, "lp-save");
    function update() {
      setText(count, selected.size + " de " + entries.length);
      save.disabled = !name.value.trim() || !selected.size;
      error.hidden = true;
    }
    const labels = new Map();
    for (const { label } of entries) labels.set(label, (labels.get(label) ?? 0) + 1);
    const items = entries.map(({ key, label, absent }) => {
      const box = h("input", { type: "checkbox", "aria-label": label });
      box.checked = selected.has(key);
      box.addEventListener("change", () => {
        if (box.checked) selected.add(key); else selected.delete(key);
        update();
      });
      const duplicate = labels.get(label) > 1;
      const row = h("label", { title: key }, [box, h("span", { class: "lp-name" }, [
        text(label), (absent || duplicate) && text(absent ? "Fora da lista atual" : key, "lp-path"),
      ])]);
      list.append(row);
      return { row, match: searchKey(label + " " + key) };
    });
    list.append(empty);
    empty.hidden = items.length > 0;
    search.addEventListener("input", () => {
      const term = searchKey(search.value.trim());
      for (const item of items) item.row.hidden = !item.match.includes(term);
      empty.hidden = items.some(item => !item.row.hidden);
    });
    name.addEventListener("input", update);
    const remove = preset && button("Excluir preset", "Excluir", () => {
      page("Excluir preset?", h("p", { class: "lp-hint", text: `“${preset.name}” será removido. Seus projetos e conversas serão mantidos.` }),
        h("div", { class: "lp-foot" }, [
          button("Cancelar", "Cancelar", () => edit(preset)),
          button("Confirmar exclusão", "Excluir preset", () => commit({
            active: state.active === preset.id ? "all" : state.active,
            presets: state.presets.filter(p => p.id !== preset.id),
          }), "lp-danger"),
        ]));
      dialog.querySelector(".lp-foot button").focus();
    }, "lp-danger");
    page(preset ? "Editar preset" : "Novo preset", h("div", { class: "lp-form" }, [
      h("label", {}, ["Nome do preset", name]),
      h("div", { class: "lp-caption" }, ["Projetos", count]), search, list,
    ]), h("div", { class: "lp-foot" }, [remove, save]), true);
    update();
    name.focus();
  }

  return {
    element,
    async start() {
      for (const old of doc.querySelectorAll("#lipp-project-filter, #lipp-presets")) old.remove();
      state = await store.load().catch(() => normalizePresets());
      paint();
      unsubscribe = store.subscribe(next => {
        if (saving) return;
        state = next;
        close();
        paint();
        changed();
      });
    },
    filter(nextScan, visibility) {
      scan = nextScan;
      win.clearTimeout(timer);
      if (privateMode() || state.active === "all") {
        if (!note.hidden) note.hidden = true;
        return;
      }
      const current = projectIndex(scan);
      const now = Date.now();
      const selected = selection(current, state, now);
      filterProjects(scan, visibility, current, selected);
      scan.projectIndex = current;
      scan.selectedProjects = selected;
      const any = [...selected].some(key => current.projects.has(key));
      if (note.hidden !== any) note.hidden = any;
      if (!any) {
        const unknown = quickFilters.has(state.active) && ![...current.projects.values()].some(p => p.at);
        setText(note, unknown ? "Sem datas de atividade disponíveis." : "Nenhum projeto neste filtro.");
      }
      if (state.active === "3d" || state.active === "7d") {
        const span = state.active === "3d" ? 3 * DAY : 7 * DAY;
        let delay = 60000;
        for (const key of selected) delay = Math.min(delay, current.projects.get(key).at + span - now);
        timer = win.setTimeout(changed, delay + 1);
      }
    },
    mount(slot) {
      if (!slot || privateMode()) {
        close();
        element.remove();
        scan = null;
        win.clearTimeout(timer);
        return;
      }
      if (element.parentElement !== slot.parent || element.nextElementSibling !== slot.before) slot.parent.insertBefore(element, slot.before);
    },
    stop() {
      close();
      unsubscribe?.();
      win.clearTimeout(timer);
      element.remove();
    },
  };
}
