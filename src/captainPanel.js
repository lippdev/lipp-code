import { createBuilder, icon } from "./dom.js";
import { T3_SELECTORS as T } from "./config.js";
import { FACES, COLORS } from "./captainModel.js";
import { SPRITES } from "./captainSprites.js";
import { POSES } from "./captainPoses.js";
import { COMMANDS, FREQUENCIES, captainBrief } from "./captainBrief.js";

export const states = {
  working: "Em andamento", waiting: "Aguardando", attention: "Aguardando você",
  failed: "Falhou", done: "Concluída", idle: "",
};

// Retain the 0.35 silhouettes in the original sidebar.
const masks = [
  "M2 2h2v2h8V2h2v4h2v7h-2v2h-3v-2H5v2H2v-2H0V6h2z",
  "M7 0h2v3h4v2h2v3h1v4h-2v2H2v-2H0V8h1V5h2V3h4z",
  "M6 1h4v2h3v2h2v7h-3v2h-2v2H6v-2H4v-2H1V5h2V3h3z",
  "M1 1h2v2h2v2h6V3h2V1h2v11h-2v2h-3v1H6v-1H3v-2H1z",
];

function pixels(rows, ink, offsetY = 0) {
  let path = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== ink) continue;
      const start = x;
      while (row[x + 1] === ink) x++;
      const width = x + 1 - start;
      path += "M" + start + " " + (y + offsetY) + "h" + width + "v1h-" + width + "z";
    }
  });
  return path;
}
// Keep color beneath the white eyes when they close. Only the grid needs
// the strip of four poses, clipped to one frame by the SVG viewport.
const solid = (rows) => rows.map((row) => row.replaceAll("o", "#"));
const art = SPRITES.map((rows) => [[pixels(rows, "#"), "currentColor"], [pixels(rows, "o"), "#fff"]]);
const animated = new Map();
function motionLayers(index) {
  if (animated.has(index)) return animated.get(index);
  const { y, frames, rhythm } = POSES[index];
  const body = solid(SPRITES[index]);
  const strip = frames[0].map((_, i) => {
    const start = body[y + i];
    body[y + i] = "";
    return start + frames.map((frame) => frame[i]).join("");
  });
  const layers = [
    [pixels(body, "#"), "currentColor"],
    [pixels(solid(strip), "#", y), "currentColor", "lipp-c-" + rhythm],
    [pixels(SPRITES[index], "o"), "#fff", "lipp-c-eyes"],
  ];
  animated.set(index, layers);
  return layers;
}

export function captainPortrait(doc, captain, { status = "idle", original = false, animate = false } = {}) {
  const face = doc.createElement("span");
  face.className = "lipp-c-face";
  face.dataset.color = captain.color;
  face.dataset.status = status;
  face.setAttribute("aria-hidden", "true");
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  const classic = original && masks[captain.face];
  svg.setAttribute("viewBox", classic ? "0 0 16 16" : "0 0 14 13");
  svg.setAttribute("shape-rendering", "crispEdges");
  const layers = classic ? [
    [masks[captain.face], "currentColor"], ["M3 7h10v5H3z", "#101724"],
    ["M5 8h2v3H5zm4 0h2v3H9z", "#f9ffff"],
  ] : animate ? motionLayers(captain.face) : art[captain.face];
  for (const [d, fill, className] of layers) {
    const path = doc.createElementNS(ns, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", fill);
    if (className) path.setAttribute("class", className);
    svg.append(path);
  }
  face.append(svg);
  return face;
}

export function createCaptainPanel({ doc, win, snapshot, update, go, toggle, assign, getView, changeView, motion }) {
  const h = createBuilder(doc);
  const text = (tag, value, cls) => h(tag, { class: cls, text: value });
  const hint = (value) => text("p", value, "lipp-c-hint");
  const button = (label, handler, cls = "") => {
    const el = h("button", { type: "button", class: cls }, [label]);
    el.onclick = handler;
    return el;
  };
  const field = (caption, node) => h("label", { class: "lipp-c-field" }, [caption, node]);
  const select = (label, choices) => h("select", { "aria-label": label },
    Object.entries(choices).map(([value, name]) => h("option", { value, text: name })));
  const area = (value, placeholder, limit, rows) => {
    const el = h("textarea", { placeholder, maxlength: limit, rows });
    el.value = value;
    return el;
  };

  let dialog;
  let selected;
  let tab;
  let list;
  let signature;
  let notice;
  const visible = () => Boolean(dialog?.isConnected);
  function close() {
    dialog?.close?.();
    dialog?.remove();
    dialog = null;
    selected = null;
    list = null;
  }
  function error(message) {
    if (!visible()) frame("Capitães");
    notice.textContent = message;
  }
  function frame(title, captain) {
    if (!visible()) {
      dialog = h("dialog", { class: "lipp-c-panel", "aria-label": "Capitães do Lipp Code" });
      dialog.oncancel = (e) => { e.preventDefault(); close(); };
      dialog.onpointerdown = (e) => {
        if (e.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
      };
      doc.body.append(dialog);
    }
    const cross = button("×", close, "lipp-c-close");
    cross.setAttribute("aria-label", "Fechar");
    const header = h("div", { class: "lipp-c-head" }, [
      captain ? captainPortrait(doc, captain) : icon(doc, "sparkle"),
      h("div", {}, [text("small", captain ? "Capitão" : "Lipp Code"), text("strong", title)]), cross,
    ]);
    const body = h("div", { class: "lipp-c-body" });
    notice = h("p", { role: "status", class: "lipp-c-notice" });
    dialog.replaceChildren(header, body, notice);
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    list = null;
    dialog.scrollTop = 0;
    return body;
  }

  function confirm(captain, label, message, change) {
    const box = frame(captain.name || "Grupo", captain);
    box.append(text("strong", label + "?"), hint(message), h("div", { class: "lipp-c-right" }, [
      button("Cancelar", () => open(captain.id)), button(label, async () => {
        const here = dialog;
        try {
          await change();
          if (here === dialog) close();
        } catch (err) { if (here === dialog) error(err.message); }
      }, "lipp-c-danger"),
    ]));
  }
  function replace(captain, entry, title) {
    confirm(captain, "Trocar capitão", "O chat “" + title + "” será o principal. A memória local anterior será removida. Pause antes as rotinas do capitão antigo no T3.", async () => {
      if (!snapshot().groups.get(entry.id)?.members.has(entry.key)) throw new Error("Este chat saiu do grupo.");
      await update(entry.id, entry, captain.key);
    });
  }

  function pick() {
    const { groups, captains } = snapshot();
    selected = null;
    const box = frame("Definir capitão");
    const available = [...groups.values()].filter((group) => !captains.some((c) => c.id === group.id));
    box.append(hint(available.length ? "Escolha o chat principal de um grupo." :
      "Cada grupo tem um capitão. Crie outro grupo no T3 ou clique com o botão direito em um chat agrupado para trocar o capitão."));
    for (const group of available) {
      const section = h("div", {}, [text("small", group.name || "Grupo")]);
      for (const member of group.members.values()) {
        const pickMember = button(text("span", member.title), async () => {
          const here = dialog;
          try {
            await assign(group.id, member.key);
            if (here === dialog) open(group.id);
          } catch (err) { if (here === dialog) error(err.message); }
        }, "lipp-c-row");
        pickMember.append(icon(doc, "plus"));
        section.append(pickMember);
      }
      if (!group.members.size) section.append(button("Expandir grupo", () => {
        close();
        for (const header of group.headers) if (header.getAttribute("aria-expanded") === "false") toggle(header);
      }, "lipp-c-link"));
      box.append(section);
    }
  }

  function inbox(working) {
    selected = null;
    const box = frame(working ? "Em atividade" : "Entrada");
    const { inbox } = snapshot(true);
    for (const member of inbox.values()) {
      if (working && !isActive(member)) continue;
      const item = button(text("span", member.title), () => {
        close();
        go(member.key, { members: inbox });
      }, "lipp-c-row");
      item.append(text("small", states[member.status], "lipp-c-state lipp-c-" + member.status));
      box.append(item);
    }
    if (!box.children.length) box.append(hint(working ? "Nenhuma conversa em atividade." : "Nenhuma conversa em aberto."));
  }

  function open(id, view = "team", command = "setup") {
    const state = snapshot();
    const captain = state.captains.find((item) => item.id === id);
    selected = captain;
    tab = view;
    if (!captain) {
      const box = frame("Capitães");
      const views = h("div", { class: "lipp-c-tabs", "aria-label": "Visão da barra lateral" });
      for (const [key, label] of [["captains", "Capitães"], ["original", "Original"]]) {
        const btn = button(label, async () => { if (await changeView(key)) close(); });
        btn.setAttribute("aria-pressed", String(getView() === key));
        views.append(btn);
      }
      box.append(views);
      const animate = h("input", { type: "checkbox" });
      animate.checked = motion.enabled();
      animate.onchange = async () => {
        animate.disabled = true;
        try { await motion.set(animate.checked); }
        catch { error("Não foi possível salvar a preferência de animação."); }
        finally {
          animate.checked = motion.enabled();
          animate.disabled = false;
        }
      };
      box.append(h("label", { class: "lipp-c-motion" }, [animate, "Animar capitães"]));
      if (win.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        box.append(hint("As animações estão pausadas pela preferência de movimento reduzido do sistema."));
      }
      box.append(hint("Clique com o botão direito em um chat dentro de um grupo e escolha “Definir como capitão”. Shift + botão direito abre o menu do T3."));
      for (const c of state.captains) {
        const row = button(captainPortrait(doc, c), () => open(c.id), "lipp-c-row");
        row.append(text("span", c.alias || c.name || "Grupo"), icon(doc, "chevron-right"));
        box.append(row);
      }
      return;
    }
    const box = frame(captain.name || "Grupo", captain);
    const tabs = h("div", { class: "lipp-c-tabs" });
    for (const [key, label] of Object.entries({ team: "Conversas", commands: "Comandos", profile: "Perfil" })) {
      const btn = button(label, () => open(id, key));
      btn.setAttribute("aria-pressed", String(view === key));
      btn.disabled = key === "commands" && captain.moved;
      tabs.append(btn);
    }
    box.append(tabs);
    if (view === "profile") profile(box, captain);
    else if (view === "commands" && !captain.moved) commands(box, captain, state, command);
    else {
      list = h("div");
      signature = null;
      box.append(list);
      refresh(state);
    }
  }

  function refresh({ groups, captains }) {
    if (!visible() || !selected) return;
    const c = captains.find((item) => item.id === selected.id);
    if (!c || c.key !== selected.key || c.moved !== selected.moved) return close();
    if (tab !== "team" || !list) return;
    const group = groups.get(c.id);
    const members = Array.from(group?.members.values() ?? []);
    const shelf = doc.querySelector(T.settledShelf);
    const more = doc.querySelector(T.settledMore);
    const closed = group?.headers.filter((el) => el.getAttribute("aria-expanded") === "false") ?? [];
    const next = JSON.stringify([members.map(({ key, title, status, section }) => [key, title, status, section]),
      closed.map((el) => el.dataset.sidebarRow), shelf?.getAttribute("aria-expanded"), more?.getAttribute("aria-disabled"), Boolean(more)]);
    if (signature === next) return;
    signature = next;
    const row = (m, lead = false) => {
      const el = button(text("span", m.title), () => {
        const fresh = snapshot();
        if (lead ? !fresh.captains.some((item) => item.key === c.key && !item.moved) : !fresh.groups.get(c.id)?.members.has(m.key)) return;
        close();
        go(m.key, fresh.groups.get(c.id));
      }, "lipp-c-row");
      if (lead) el.prepend(captainPortrait(doc, c));
      if (states[m.status]) el.append(text("small", states[m.status], "lipp-c-state lipp-c-" + m.status));
      else el.append(icon(doc, "chevron-right"));
      return el;
    };
    const lead = group?.members.get(c.key);
    const nodes = [];
    if (c.moved) nodes.push(hint("O capitão saiu do grupo. Escolha outro chat com o botão direito ou remova o vínculo em Perfil."));
    else {
      nodes.push(text("small", "Chat principal"), row(lead ?? { key: c.key, title: "Abrir capitão" }, true));
      nodes.push(h("div", { class: "lipp-c-quick" }, [
        button("Ativar capitão", () => open(c.id, "commands"), "lipp-c-primary"),
        button("Pedir resumo", () => open(c.id, "commands", "summary")),
      ]));
    }
    for (const [section, title] of [["open", "Em aberto"], ["snoozed", "Adiadas"], ["settled", "Guardadas"]]) {
      const chats = members.filter((m) => m.key !== c.key &&
        (section === "open" ? !["settled", "snoozed"].includes(m.section) : section === m.section));
      if (!chats.length) continue;
      nodes.push(text("small", title + " · " + chats.length));
      for (const m of chats) nodes.push(row(m));
    }
    if (closed.length) nodes.push(button("Expandir grupo no T3", () => {
      for (const header of closed) toggle(header);
    }, "lipp-c-link"));
    if (shelf?.getAttribute("aria-expanded") === "false") {
      nodes.push(button("Mostrar guardadas no T3", () => shelf.click(), "lipp-c-link"));
    } else if (more) {
      const load = button("Carregar mais guardadas", () => more.click(), "lipp-c-link");
      load.disabled = more.getAttribute("aria-disabled") === "true";
      nodes.push(load);
    }
    nodes.push(hint("Lista de chats carregados pelo T3. O resumo pode consultar também o restante do grupo."));
    list.replaceChildren(...nodes);
  }

  function profile(box, captain) {
    const draft = { ...captain };
    const alias = h("input", { maxlength: 32, placeholder: captain.name || "Nome do grupo" });
    alias.value = captain.alias || "";
    const identity = h("div", { class: "lipp-c-identity" });
    const mission = area(draft.mission, "O que o capitão deve coordenar?", 600, 2);
    const notes = area(draft.notes, "Decisões, objetivos, limites…", 4000, 4);
    function paint() {
      const choices = (key, options) => h("div", { class: "lipp-c-options" }, options.map((name, i) => {
        const choice = key === "face" ? captainPortrait(doc, { ...draft, face: i }) :
          h("span", { class: "lipp-c-swatch", "data-color": i });
        const btn = button(choice, () => {
          draft[key] = i;
          paint();
          identity.querySelector('[aria-label="' + name + '"]')?.focus();
        });
        btn.title = name;
        btn.setAttribute("aria-label", name);
        btn.setAttribute("aria-pressed", String(i === draft[key]));
        return btn;
      }));
      identity.replaceChildren(choices("face", FACES), choices("color", COLORS));
    }
    paint();
    const save = button("Salvar perfil", async () => {
      const here = dialog;
      try {
        await update(captain.id, { ...draft, alias: alias.value, mission: mission.value, notes: notes.value }, captain.key);
        if (here === dialog) open(captain.id);
      } catch (err) { if (here === dialog) error(err.message); }
    }, "lipp-c-primary");
    const remove = button("Remover capitão", () => confirm(captain, "Remover capitão",
      "O grupo e as conversas ficam no T3. O perfil e as notas locais serão apagados. Pause antes as rotinas no T3, se houver.",
      () => update(captain.id, null, captain.key)), "lipp-c-link lipp-c-danger");
    box.append(field("Nome na grade", alias), identity, field("Missão", mission), field("Memória local", notes),
      hint("Estas notas entram nas próximas mensagens preparadas. Para atualizar o chat, envie “Ativar capitão” novamente."),
      h("div", { class: "lipp-c-right" }, [remove, save]));
  }

  function commands(box, captain, state, action) {
    const group = state.groups.get(captain.id);
    const command = select("Comando", COMMANDS);
    command.value = action;
    const task = area("", "Descreva o que fazer…", 2000, 3);
    const freq = select("Frequência", FREQUENCIES);
    const time = h("input", { type: "time", value: "09:00", "aria-label": "Horário" });
    const target = h("select", { "aria-label": "Destino" });
    const controls = h("div");
    const preview = h("textarea", { readonly: true, rows: 5, "aria-label": "Mensagem para revisar" });
    const review = h("details", {}, [h("summary", { text: "Revisar mensagem" }), preview]);
    const tips = {
      setup: "Envie uma vez no chat principal para orientar o agente e pedir um primeiro panorama. Depois converse normalmente.",
      summary: "Peça o progresso do grupo, os bloqueios e as decisões pendentes, incluindo chats guardados.",
      dispatch: "O capitão confere o destino e envia somente a tarefa ao chat escolhido.",
      handoff: "O capitão repassa a tarefa a outro grupo, sem anexar histórico ou memória.",
      routine: "Após o envio, o agente usa o agendador do T3. A rotina guarda uma cópia da missão e das notas. Gerencie no T3.",
      pause: "Peça para pausar somente as rotinas do Lipp Code vinculadas a este grupo e chat.",
    };
    function content() {
      const fresh = snapshot();
      const current = fresh.captains.find((c) => c.id === captain.id);
      if (!current || current.moved || current.key !== captain.key) throw new Error("Selecione o capitão novamente.");
      return captainBrief(current, { command: command.value, task: task.value, to: target.value, frequency: freq.value, time: time.value },
        { captains: fresh.captains.filter((c) => !c.moved), group: fresh.groups.get(captain.id) });
    }
    function refreshPreview() {
      notice.textContent = "";
      time.hidden = !["weekdays", "daily"].includes(freq.value);
      try { preview.value = content(); } catch (err) { preview.value = err.message; }
    }
    function fields() {
      const mode = command.value;
      controls.replaceChildren(hint(tips[mode]));
      if (mode === "dispatch" || mode === "handoff") {
        const choices = mode === "dispatch" ? Array.from(group?.members.values() ?? []).filter((m) =>
          m.key !== captain.key && !["settled", "snoozed"].includes(m.section)) :
          state.captains.filter((c) => c.id !== captain.id && !c.moved);
        target.replaceChildren(h("option", { value: "", text: choices.length ? "Escolha o destino" : "Nenhum destino disponível" }),
          ...choices.map((m) => h("option", { value: m.key, text: m.title || m.name || m.key })));
        controls.append(field("Destino", target));
      }
      if (mode === "routine") controls.append(h("div", { class: "lipp-c-quick" }, [freq, time]));
      if (["routine", "dispatch", "handoff"].includes(mode)) controls.append(field("Tarefa", task));
      refreshPreview();
    }
    command.onchange = fields;
    controls.oninput = refreshPreview;
    fields();
    const submit = button("Copiar e abrir chat", async () => {
      let message;
      try { message = content(); } catch (err) { error(err.message); return; }
      const here = dialog;
      try {
        await win.navigator.clipboard.writeText(message);
      } catch {
        if (here !== dialog) return;
        review.open = true;
        preview.value = message;
        preview.select();
        error("Copie a mensagem selecionada e cole no chat do capitão.");
        return;
      }
      if (here !== dialog) return;
      const latest = snapshot();
      if (!latest.captains.some((c) => c.id === captain.id && c.key === captain.key && !c.moved)) return close();
      close();
      go(captain.key, latest.groups.get(captain.id));
    }, "lipp-c-primary");
    box.append(field("Comando", command), controls, review, hint("Cole no chat principal e envie para executar. Nada é enviado automaticamente."), submit);
  }
  return { open, close, error, refresh, visible, replace, pick, inbox };
}

export const isActive = (member) => ["working", "waiting", "attention"].includes(member.status);
