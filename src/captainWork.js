import { createBuilder, icon, setText, uniqueId } from "./dom.js";
import { AREAS, STAGES } from "./captainModel.js";

const pages = {
  attention: ["Precisa de você", "decision"],
  running: ["Em atividade", "list-checks"],
  board: ["Entregas", "milestone"],
};

const examples = {
  game: ["Build jogável da fase 2", "O jogador consegue concluir a fase sem travar."],
  oss: ["Publicar a versão 2.0", "Testes passaram e as notas da versão estão prontas."],
  product: ["Validar o fluxo de cadastro", "Os critérios da história foram validados com o time."],
};

function projectOf(thread) {
  const name = thread?.project;
  return name && !/^(no project|sem projeto)$/i.test(name) ? name : thread?.groupName || "";
}

function context(thread) {
  return [...new Set([thread.groupName, projectOf(thread)].filter(Boolean))].join(" / ");
}

export function createCaptainWork({ doc, win, snapshot, go, save }) {
  const h = createBuilder(doc);
  const text = (tag, value, cls) => h(tag, { class: cls, text: value });
  const button = (children, action, cls, label) => {
    const el = h("button", { type: "button", class: cls, "aria-label": label, title: label }, children);
    el.onclick = action;
    return el;
  };
  const select = (label, entries, value) => {
    const el = h("select", { "aria-label": label }, entries.map(([id, title]) =>
      h("option", { value: id, text: title })));
    el.value = value;
    return el;
  };
  let dialog, body, note, mode, signature;
  let area = "", project = "", history = false;
  let saving = false;

  function close() {
    dialog?.close?.();
    dialog?.remove();
    dialog = body = note = mode = signature = null;
  }

  function frame(page, title = pages[page][0]) {
    mode = page;
    signature = null;
    if (!dialog) {
      dialog = h("dialog", { class: "lipp-c-panel lipp-work" });
      dialog.oncancel = (event) => { event.preventDefault(); close(); };
      dialog.onpointerdown = (event) => {
        if (event.target !== dialog || mode === "editor") return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
      };
      doc.body.append(dialog);
    }
    dialog.dataset.page = page;
    dialog.setAttribute("aria-label", title);
    const header = h("header", {}, [
      icon(doc, pages[page]?.[1] ?? "milestone"), text("h2", title),
      page === "board" && button([icon(doc, "plus"), "Nova entrega"], () => edit(), "lipp-c-primary"),
      button("×", close, "lipp-c-close", "Fechar"),
    ]);
    body = h("div", { class: "lipp-w-body" });
    note = h("div", { role: "status", class: "lipp-w-notice" });
    dialog.replaceChildren(header, body, note);
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    }
  }

  function open(page) {
    area = project = "";
    history = false;
    show(page);
  }
  function show(page) {
    frame(page);
    refresh(snapshot(true));
  }
  function visit(key) {
    const { threads } = snapshot(true);
    close();
    go(key, { members: threads });
  }

  // Preserve scroll, open selects and unfinished edits through T3's frequent rerenders.
  function refresh(state) {
    if (!dialog || mode === "editor" || saving) return;
    const { attention, reviews, running } = state.queues;
    const list = mode === "running" ? running : attention;
    const key = mode === "board" ? [state.deliveries, area, project, history] :
      [list.map((t) => [t.key, t.title, t.status, t.request, context(t)]), mode === "attention" && reviews];
    const next = JSON.stringify(key);
    if (signature === next) return;
    signature = next;
    const top = body.scrollTop;
    const focus = doc.activeElement?.getAttribute("aria-label");
    body.replaceChildren();
    if (mode === "board") board(state);
    else queue(list, reviews);
    if (focus) [...body.querySelectorAll("[aria-label]")].find((el) => el.getAttribute("aria-label") === focus)?.focus({ preventScroll: true });
    body.scrollTop = top;
  }

  function section(root, label, rows, tone) {
    if (!rows.length) return;
    root.append(h("section", { "data-tone": tone }, [
      h("h3", {}, [label, text("span", String(rows.length))]), ...rows,
    ]));
  }

  function queue(list, reviews) {
    const groups = new Map();
    for (const thread of list) {
      const label = thread.status === "working" ? "Em execução" : thread.status === "waiting" ? "Aguardando"
        : thread.status === "failed" ? "Falhas e limites" : thread.request === "approval" ? "Aprovações"
        : thread.request === "question" ? "Perguntas" : "Outros pedidos";
      const line = button([h("span", {}, [text("strong", thread.title), text("small", context(thread))]),
        icon(doc, "chevron-right")], () => visit(thread.key), "lipp-w-thread");
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(line);
    }
    for (const [label, tone] of [["Aprovações", "review"], ["Perguntas", "review"], ["Outros pedidos", "review"],
      ["Falhas e limites", "error"], ["Em execução", "doing"], ["Aguardando", "next"]]) {
      section(body, label, groups.get(label) ?? [], tone);
    }
    if (mode === "attention") section(body, "Entregas em revisão", reviews.map(deliveryRow), "review");
    if (!body.children.length) body.append(text("p", mode === "attention"
      ? "Nenhum pedido ou entrega aguardando sua revisão." : "Nenhuma conversa em execução.", "lipp-w-empty"));
  }

  async function commit(before, after, onSuccess) {
    if (saving) return;
    const current = body;
    saving = true;
    current.inert = true;
    try {
      await save(before, after);
      saving = false;
      if (current === body) onSuccess();
    } catch (err) {
      if (current === body) setText(note, err.message || "Não foi possível salvar. Tente novamente.");
    } finally {
      saving = false;
      current.inert = false;
    }
  }

  function deliveryRow(item) {
    const meta = h("small", {}, [icon(doc, item.area), AREAS[item.area], " / ", item.project]);
    const label = button(h("span", {}, [meta, text("strong", item.title),
      item.criteria && text("span", item.criteria, "lipp-w-criteria")]), () => edit(item),
      "lipp-w-label", "Editar " + item.title);
    const stage = select("Etapa de " + item.title, Object.entries(STAGES), item.stage);
    stage.onchange = () => {
      const value = stage.value;
      stage.value = item.stage;
      commit(item, { ...item, stage: value }, () => {
        refresh(snapshot(true));
        setText(note, item.title + " · " + STAGES[value]);
      });
    };
    return h("div", { class: "lipp-w-item", "data-area": item.area }, [
      label, item.key && button(icon(doc, "external-link"), () => visit(item.key), "lipp-w-jump", "Abrir conversa de " + item.title), stage,
    ]);
  }

  function board({ deliveries, threads }) {
    const side = h("nav", { "aria-label": "Filtrar entregas" });
    const main = h("div", { class: "lipp-w-results" });
    body.append(side, main);
    const filter = (id, label, glyph, count) => {
      const el = button([icon(doc, glyph), label, text("small", String(count))], () => {
        history = id === "done";
        area = history ? "" : id;
        project = "";
        refresh(snapshot(true));
      }, "", label);
      el.setAttribute("aria-pressed", String(history ? id === "done" : id === area));
      side.append(el);
    };
    const openItems = deliveries.filter((item) => item.stage !== "done");
    filter("", "Todas", "grid", openItems.length);
    for (const [id, label] of Object.entries(AREAS)) filter(id, label, id, openItems.filter((item) => item.area === id).length);
    filter("done", "Concluídas", "list-checks", deliveries.length - openItems.length);
    const items = history ? deliveries.filter((item) => item.stage === "done")
      : openItems.filter((item) => !area || item.area === area);
    const names = [...new Set(items.map((item) => item.project))].sort((a,b) => a.localeCompare(b));
    if (!names.includes(project)) project = "";
    if (names.length > 1) {
      const projects = select("Filtrar por projeto", [["", "Todos os projetos"], ...names.map((name) => [name, name])], project);
      projects.onchange = () => { project = projects.value; refresh(snapshot(true)); };
      main.append(projects);
    }
    for (const [stage, label] of Object.entries(STAGES)) {
      const matching = items.filter((d) => d.stage === stage && (!project || project === d.project));
      section(main, stage === "done" ? "Concluídas" : label, matching.map(deliveryRow), stage);
    }
    if (items.length) return;
    if (history) {
      main.append(text("p", "As entregas concluídas ficam aqui.", "lipp-w-empty"));
      return;
    }
    const intro = h("div", { class: "lipp-w-start" }, [
      text("strong", area ? "Primeira entrega de " + AREAS[area] : "O que você quer entregar?"),
      text("p", area ? "Por exemplo, " + examples[area][0].toLocaleLowerCase("pt-BR") + "." :
        "Acompanhe uma build, uma versão ou uma história de produto. Escolha uma conversa ou crie uma entrega do zero."),
    ]);
    main.append(intro);
    const seen = new Set();
    const picks = [];
    for (const thread of threads.values()) {
      const name = projectOf(thread);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      picks.push(button([h("span", {}, [text("strong", name), text("small", thread.title)]), icon(doc, "plus")],
        () => edit(null, thread.key), "lipp-w-thread", "Usar conversa " + thread.title));
      if (picks.length === 6) break;
    }
    section(main, "Começar com uma conversa", picks, "doing");
  }

  function edit(item = null, key = "") {
    const back = mode === "attention" ? "attention" : "board";
    const { threads, deliveries } = snapshot(true);
    frame("editor", item ? "Editar entrega" : "Nova entrega");
    const field = (name, control) => h("label", {}, [text("span", name), control]);
    const category = select("Área", [["", "Escolha a área"], ...Object.entries(AREAS)], item?.area || area);
    category.required = true;
    const stage = select("Etapa", Object.entries(STAGES), item?.stage ?? "next");
    const optionsId = uniqueId("projects");
    const names = new Set([...deliveries.map((d) => d.project), ...[...threads.values()].map(projectOf)]);
    const suggestions = h("datalist", { id: optionsId }, [...names].filter(Boolean).map((value) => h("option", { value })));
    const name = h("input", { type: "text", required: true, maxlength: 100, list: optionsId, placeholder: "Nome do projeto ou repositório" });
    name.value = item?.project || project || projectOf(threads.get(key));
    const title = h("input", { type: "text", required: true, maxlength: 140, value: item?.title || "" });
    const criteria = h("textarea", { rows: 3, maxlength: 800 });
    criteria.value = item?.criteria ?? "";
    const example = () => {
      const [what, when] = examples[category.value] ?? ["Qual é o próximo resultado?", "O que precisa estar funcionando para concluir?"];
      title.placeholder = what;
      criteria.placeholder = when;
    };
    category.onchange = example;
    example();

    const current = item?.key ?? key;
    const options = [["", "Sem vínculo"]];
    if (current && !threads.has(current)) options.push([current, "Manter conversa vinculada"]);
    for (const t of threads.values()) options.push([t.key, [context(t), t.title].filter(Boolean).join(" — ")]);
    const target = select("Conversa", options, current);
    target.onchange = () => {
      if (!name.value.trim()) name.value = projectOf(threads.get(target.value));
    };

    const cancel = button("Cancelar", () => show(back));
    const submit = h("button", { type: "submit", class: "lipp-c-primary", text: item ? "Salvar" : "Criar entrega" });
    const actions = h("div", { class: "lipp-w-actions" }, [cancel, submit]);
    if (item) {
      const remove = button("Excluir", () => {
        const confirm = button("Confirmar exclusão", () => commit(item, null, () => show(back)), "lipp-c-danger");
        const undo = button("Voltar", () => { actions.replaceChildren(remove, cancel, submit); remove.focus(); });
        actions.replaceChildren(confirm, undo);
        undo.focus();
      }, "lipp-c-danger");
      actions.prepend(remove);
    }
    const form = h("form", {}, [
      h("div", { class: "lipp-w-pair" }, [field("Área", category), field("Etapa", stage)]),
      field("Projeto", name), suggestions, field("Entrega", title), field("Critério de aceite (opcional)", criteria),
      field("Conversa", target), text("small", "Salvo neste dispositivo. O vínculo abre o chat sem enviar mensagens."), actions,
    ]);
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!name.value.trim() || !title.value.trim() || !category.value) {
        setText(note, "Preencha a área, o projeto e a entrega.");
        return;
      }
      const after = {
        id: item?.id ?? win.crypto.getRandomValues(new Uint32Array(4)).join("-"),
        title: title.value.trim(), project: name.value.trim(), area: category.value, stage: stage.value,
        criteria: criteria.value.trim(), key: target.value,
      };
      commit(item, after, () => {
        area = area && after.stage !== "done" ? after.area : "";
        project = "";
        history = after.stage === "done";
        show(back);
      });
    };
    body.append(form);
    (category.value ? title : category).focus();
  }

  function add(key) {
    area = project = "";
    history = false;
    edit(null, key);
  }

  return { open, add, refresh, close };
}
