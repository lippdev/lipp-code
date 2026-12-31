import { BOT_LIMITS, T3_SELECTORS } from "./config.js";
import { botEditor, face } from "./botEditor.js";
import { briefing, CHIEF, putMember, removeMember, routineLabel } from "./botTeam.js";
import { createBuilder, icon, setText, uniqueId } from "./dom.js";
import { parseRowStatus } from "./bots.js";
import { createBotChat } from "./botChat.js";
import { createMissionPanel } from "./missionPanel.js";

const statusLabels = { working: "Trabalhando", waiting: "Aguardando", attention: "Precisa de você", failed: "Falha", done: "Concluída", idle: "Disponível" };

/** The directory only writes local profiles. T3 owns chats, model selection and schedules. */
export function createBotWorkspace(doc, { store, getThreads, getLegacy, openThread, changed, privateMode, request, currentProject = () => null }) {
  const win = doc.defaultView;
  const h = createBuilder(doc);
  const button = (label, action, cls = "") => {
    const el = h("button", { type: "button", class: cls, text: label });
    el.addEventListener("click", action);
    return el;
  };
  const titleId = uniqueId("bots");
  const dialog = h("dialog", { id: "lipp-bots", "aria-labelledby": titleId, lang: "pt-BR" });
  const tree = h("nav", { class: "lt-tree", "aria-label": "Organograma" });
  const detail = h("section", { class: "lt-detail", tabindex: "-1", "aria-label": "Perfil do bot" });
  const message = h("div", { role: "status", class: "lt-notice", "aria-live": "polite" });
  const count = h("span", { class: "lt-count" });
  const launcher = h("div", { id: "lipp-bots-launcher", lang: "pt-BR" });
  const show = button("Bots", () => open(), "lt-open");
  show.setAttribute("aria-label", "Bots");
  show.setAttribute("aria-haspopup", "dialog");
  const glyph = h("span", { class: "lt-glyph", "aria-hidden": "true" });
  show.prepend(glyph);
  show.append(count);
  const quick = button("+", () => open(true), "lt-quick");
  quick.setAttribute("aria-label", "Criar bot");
  quick.title = "Criar bot";
  launcher.append(show, quick);
  const close = button("", () => dismiss());
  close.setAttribute("aria-label", "Fechar");
  close.append(icon(doc, "x"));
  const add = button("+ Criar bot", () => edit(), "lt-primary");
  const heading = h("div", { class: "lt-header" }, [
    h("h2", { id: titleId, text: "Bots" }), add, close,
  ]);
  dialog.append(heading, h("div", { class: "lt-workspace" }, [tree, detail]), message);
  let team = [];
  let people = [];
  let sessions = [];
  const manualThreads = () => getThreads().filter((t) => !sessions.some((s) => s.key === t.key));
  let sessionSignature = "";
  function syncPeople() {
    const claimed = new Set(team.map((m) => m.thread).filter(Boolean));
    people = team.map((bot) => {
      const threads = bot.thread ? [bot.thread] : [];
      for (const s of sessions) {
        if (s.botId === bot.id && !claimed.has(s.key) && bot.projects.some((p) => p.id === s.projectId)) {
          threads.push(s.key);
          claimed.add(s.key);
        }
      }
      return { ...bot, threads };
    });
    changed(people);
  }
  async function connectedRequest(action, payload) {
    const data = await request(action, payload);
    if (!stopped && data.environmentId && Array.isArray(data.sessions)) {
      const signature = JSON.stringify([data.environmentId, data.sessions]);
      if (signature !== sessionSignature) {
        sessions = data.sessions.map((s) => ({ ...s, key: data.environmentId + ":" + s.threadId }));
        sessionSignature = signature;
        syncPeople();
      }
    }
    return data;
  }
  let selected = "";
  let editing = false;
  let dirty = false;
  let saving = false;
  let stopped = false;
  let snapshot;
  let unsubscribe;
  const collapsed = new Set();
  const chat = createBotChat(doc, { request, store, getTeam: () => team, currentProject, openThread, privateMode });
  const byId = (id) => team.find((m) => m.id === id);
  const reports = (id) => team.filter((m) => m.manager === id);
  const notice = (text) => setText(message, text);
  const discard = () => !saving && (!dirty || win.confirm("Descartar as alterações deste bot?"));
  let tab = "team";
  const tabs = h("nav", { class: "lm-tabs", "aria-label": "Seções dos bots" });
  function markTab(next) {
    tab = next;
    dirty = false;
    editing = next !== "team" && next !== "activity";
    add.hidden = next !== "team";
    snapshot = JSON.stringify(team);
    for (const item of tabs.children) item.setAttribute("aria-current", String(item.value === tab));
  }
  const missions = request && createMissionPanel(doc, {
    tree, detail, button, request: connectedRequest, notice, discard, getThreads, team: () => team, selected: () => selected,
    select: (id) => { selected = id; },
    onChange: markTab,
    save(bot) {
      try {
        persist(putMember(team, bot), bot.id, "Projetos salvos. Envie uma missão para começar.");
      } catch (error) { notice(error.message); }
    },
    openThread(key) { if (discard()) { dismiss(true); openThread(key); } },
  });
  if (missions) {
    for (const [key, title] of Object.entries({ team: "Equipe", projects: "Projetos", missions: "Missões", activity: "Atividade", memory: "Memória" })) {
      const item = button(title, () => {
        if (key !== "team") missions.open(key);
        else if (discard()) render();
      });
      item.value = key;
      tabs.append(item);
    }
    heading.after(tabs);
  }
  function dismiss(force = false) {
    if (!force && !discard()) return;
    missions?.stop();
    if (dialog.open && dialog.close) dialog.close();
    dialog.removeAttribute("open");
    dialog.remove();
    detail.replaceChildren();
    tree.replaceChildren();
    editing = dirty = false;
  }
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); dismiss(); });
  dialog.addEventListener("input", (event) => {
    if (editing && event.target.type !== "search" && !event.target.hasAttribute("data-lm-picker")) dirty = true;
  });
  dialog.addEventListener("click", (e) => {
    if (editing && e.target.closest(".lt-colors, .lt-form .lt-link")) dirty = true;
  });
  function accept(next) {
    team = next;
    setText(count, team.length || "");
    syncPeople();
    if (!dialog.open || saving) return;
    if (editing) notice("A equipe mudou em outra janela. Cancele e abra o perfil novamente antes de salvar.");
    else if (tab === "team") render();
  }
  async function persist(next, id, text) {
    if (saving) return;
    saving = true;
    dialog.setAttribute("aria-busy", "true");
    try {
      const current = await store.load();
      if (JSON.stringify(current) !== snapshot) {
        accept(current);
        notice("A equipe mudou. Cancele e abra o perfil novamente para não sobrescrever alterações.");
        return;
      }
      const saved = await store.save(next);
      if (stopped) return;
      if (JSON.stringify(team) !== JSON.stringify(saved)) accept(saved);
      selected = id;
      for (let parent = byId(id)?.manager; parent; parent = byId(parent)?.manager) collapsed.delete(parent);
      render();
      notice(text);
      detail.focus();
    } catch {
      notice("Não foi possível salvar. Confira o armazenamento local e tente novamente.");
    } finally {
      saving = false;
      dialog.removeAttribute("aria-busy");
    }
  }
  function edit(member = null, defaults = {}) {
    if (!discard()) return;
    if (!member && team.length >= BOT_LIMITS.maxBots) {
      notice(`Você já tem ${BOT_LIMITS.maxBots} bots. Remova um perfil para criar outro.`);
      return;
    }
    snapshot = JSON.stringify(team);
    const id = member?.id ?? Array.from(win.crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join("");
    const form = botEditor(doc, {
      team, initial: member ?? { id, ...defaults }, threads: manualThreads(),
      onCancel: () => { if (!saving) render(); },
      onSave: (draft) => {
        try {
          persist(putMember(team, draft), id, member ? "Alterações salvas." : "Bot criado.");
        } catch (error) { notice(error.message); }
      },
    });
    editing = true;
    add.hidden = true;
    dirty = false;
    notice("");
    detail.replaceChildren(form);
    focusDetail();
    form.elements.namedItem("name").focus({ preventScroll: true });
  }
  function focusDetail() {
    detail.scrollTop = 0;
    detail.focus({ preventScroll: true });
    if (win.innerWidth <= 720) detail.scrollIntoView?.({ block: "start" });
  }
  function choose(id) {
    if (!discard()) return;
    selected = id;
    render();
    focusDetail();
  }
  function branch(bot) {
    const children = reports(bot.id);
    const row = button("", () => choose(bot.id), "lt-node");
    row.dataset.member = bot.id;
    row.setAttribute("aria-current", String(bot.id === selected));
    row.append(face(doc, bot), h("span", { class: "lt-identity" }, [
      h("strong", { text: bot.name }), h("small", { text: bot.role || "Bot" }),
    ]));
    row.title = [bot.name, bot.role].filter(Boolean).join(" · ");
    const item = h("li");
    const line = h("div", { class: "lt-line" }, [row]);
    item.append(line);
    if (children.length) {
      const folded = collapsed.has(bot.id);
      const toggle = button(folded ? "+" : "−", () => {
        if (folded) collapsed.delete(bot.id);
        else collapsed.add(bot.id);
        const replacement = branch(bot);
        item.replaceWith(replacement);
        replacement.querySelector(".lt-fold").focus();
      }, "lt-fold");
      toggle.setAttribute("aria-label", `${folded ? "Mostrar" : "Recolher"} equipe de ${bot.name}`);
      toggle.setAttribute("aria-expanded", String(!folded));
      line.append(toggle);
      if (!folded) item.append(h("ul", {}, children.map(branch)));
    }
    return item;
  }
  function drawTree() {
    const roots = reports("");
    const unclaimed = getLegacy().filter((b) => !team.some((m) => m.thread === b.key));
    tree.replaceChildren(
      h("div", { class: "lt-title" }, [h("h3", { text: "Organograma" }), h("small", { text: `${team.length} / ${BOT_LIMITS.maxBots}` })]),
      h("div", { class: "lt-owner", text: "Você" }),
      h("ul", {}, roots.map(branch)),
    );
    if (!roots.length) tree.append(button("+ Adicionar Chief of Staff", () => edit(null, CHIEF), "lt-first"));
    if (unclaimed.length) {
      tree.append(h("h4", { text: "Bots das conversas" }));
      for (const b of unclaimed) {
        const name = b.titleLabel || "Bot";
        const action = button(`+ ${name}`, () => edit(null, { ...b.prefs, name, thread: b.key }), "lt-import");
        action.title = `Adicionar ${name} ao organograma`;
        tree.append(action);
      }
    }
  }
  async function copy(bot, schedule, thenOpen = false) {
    const text = briefing(team, bot, schedule);
    try {
      await win.navigator.clipboard.writeText(text);
    } catch {
      const fallback = h("textarea", { readonly: true, rows: 5, "aria-label": "Texto para copiar" });
      fallback.value = text;
      detail.querySelector("textarea[readonly]")?.remove();
      detail.append(fallback);
      fallback.select();
      notice("Use Ctrl+C para copiar o texto selecionado.");
      return;
    }
    if (!dialog.open || selected !== bot.id || editing) return;
    notice(schedule ? "Pedido copiado. Envie na conversa para solicitar o agendamento." : "Instruções copiadas. Cole na conversa para começar.");
    if (thenOpen) {
      const start = doc.querySelector(T3_SELECTORS.newThreadButton);
      if (!bot.thread && !start) return;
      dismiss();
      if (bot.thread) openThread(bot.thread);
      else start.click();
    }
  }
  function confirmRemoval(bot) {
    const n = reports(bot.id).length;
    const parent = byId(bot.manager);
    const consequence = n ? ` A equipe direta passará a responder a ${parent?.name ?? "você"}.` : "";
    snapshot = JSON.stringify(team);
    detail.replaceChildren(
      h("h3", { text: `Remover ${bot.name} da equipe?` }),
      h("p", { text: `A conversa e as tarefas do T3 serão mantidas.${consequence}` }),
      h("div", { class: "lt-actions" }, [
        button("Cancelar", render),
        button("Confirmar remoção", () => persist(removeMember(team, bot), bot.manager, "Perfil removido."), "lt-danger"),
      ]),
    );
    focusDetail();
  }
  function profile(bot) {
    const manager = byId(bot.manager);
    const children = reports(bot.id);
    const threads = manualThreads();
    const linked = threads.find((t) => t.key === bot.thread);
    const current = threads.find((t) => t.current && !team.some((m) => m.thread === t.key));
    const data = h("dl");
    const line = (label, value) => data.append(h("dt", { text: label }), h("dd", {}, [value]));
    line("Responde a", manager ? button(manager.name, () => choose(manager.id), "lt-link") : "Você");
    if (children.length) line("Equipe direta", h("div", { class: "lt-actions" }, children.map((m) => button(m.name, () => choose(m.id), "lt-link"))));
    line("Modelo preferido", bot.model || "Da conversa");
    if (missions) {
      const n = bot.projects.length;
      line("Projetos", button(n ? bot.projects.map((p) => p.title).join(", ") : "Escolher projetos", () => missions.open("projects"), "lt-link"));
    }
    if (bot.thread) {
      line("Conversa", button(linked?.title || "Abrir no T3", () => { dismiss(); openThread(bot.thread); }, "lt-link"));
    } else if (current) {
      const link = button("Vincular conversa atual", () => {
        if (saving) return;
        snapshot = JSON.stringify(team);
        try {
          persist(putMember(team, { ...bot, thread: current.key }), bot.id, "Conversa vinculada. O título original foi mantido no T3.");
        } catch (error) { notice(error.message); }
      }, "lt-link");
      line("Conversa", h("div", { class: "lt-actions" }, [link, h("small", { text: current.title })]));
    } else line("Conversa", "Sem vínculo");
    if (linked?.ariaLabel) line("Estado no T3", statusLabels[parseRowStatus(linked.ariaLabel, linked.title)]);
    line("Frequência", routineLabel(bot));
    const actions = h("div", { class: "lt-actions" });
    const canStart = bot.thread || doc.querySelector(T3_SELECTORS.newThreadButton);
    if (canStart) actions.append(button(bot.thread ? "Copiar e abrir conversa" : "Copiar e iniciar conversa", () => copy(bot, false, true), "lt-primary"));
    actions.append(button("Copiar instruções", () => copy(bot, false)));
    const note = bot.thread
      ? "Cole as instruções na conversa. O modelo é escolhido no seletor do T3."
      : "Depois de enviar as instruções, volte a Bots e escolha Vincular conversa atual.";
    detail.append(
      h("div", { class: "lt-profile" }, [face(doc, bot), h("div", { class: "lt-identity" }, [
        h("h3", { text: bot.name }), h("p", { text: bot.role || "Bot" }),
      ]), button("Editar", () => edit(bot))]),
      h("div", { class: "lt-actions" }, [
        button("+ Adicionar subordinado", () => edit(null, { manager: bot.id }), "lt-link"),
        missions && bot.projects.length ? button("Nova missão", () => missions.open("missions")) : null,
      ]),
      data,
      h("h4", { text: "Instruções" }),
      h("p", { class: "lt-brief", text: bot.instructions || "Edite o perfil para definir as responsabilidades deste bot." }),
      actions, h("small", { text: note }),
    );
    if (bot.routine !== "manual") detail.append(
      button("Copiar pedido de agendamento", () => copy(bot, true)),
      h("small", { text: "Envie o pedido no T3 para agendar. Confira as tarefas existentes antes de enviar de novo." }),
    );
    detail.append(button("Remover bot", () => confirmRemoval(bot), "lt-danger"));
  }
  function render() {
    missions?.stop();
    markTab("team");
    tree.classList.remove("lm-side");
    editing = dirty = false;
    add.hidden = false;
    notice("");
    selected = byId(selected)?.id ?? team[0]?.id ?? "";
    drawTree();
    detail.replaceChildren();
    if (selected) profile(byId(selected));
    else detail.append(h("div", { class: "lt-intro" }, [
      h("div", { class: "lt-sample", "aria-hidden": "true" }, [
        face(doc, CHIEF), face(doc, { color: "teal", shape: "circle" }), face(doc, { color: "orange", shape: "square" }),
      ]),
      h("h3", { text: "Monte sua equipe" }),
      h("p", { text: "Comece com um Chief of Staff para coordenar o trabalho ou crie um bot com outro cargo." }),
      button("Criar Chief of Staff", () => edit(null, CHIEF), "lt-primary"),
      button("Criar outro bot", () => edit(), "lt-link"),
    ]));
  }
  function open(create = false) {
    if (privateMode() || dialog.open || stopped) return;
    doc.body.append(dialog);
    render();
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute("open", "");
    if (create) edit();
  }
  return {
    open,
    members: () => people,
    chat: chat.open,
    async start() {
      for (const old of doc.querySelectorAll("#lipp-bots-launcher, #lipp-bots")) old.remove();
      accept(await store.load());
      unsubscribe = store.subscribe(accept);
      if (request && !privateMode() && team.some((m) => m.projects.length)) connectedRequest("links").catch(() => {});
    },
    mount(slot) {
      if (privateMode()) chat.close();
      if (privateMode() || !slot) {
        if (launcher.isConnected) launcher.remove();
        if (privateMode() && dialog.open) dismiss(true);
        return;
      }
      if (launcher.parentElement !== slot.parent || launcher.nextElementSibling !== slot.before) slot.parent.insertBefore(launcher, slot.before);
    },
    stop() {
      stopped = true;
      chat.close();
      unsubscribe?.();
      launcher.remove();
      dismiss(true);
    },
  };
}
