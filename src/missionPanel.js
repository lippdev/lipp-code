import { createBuilder, uniqueId } from "./dom.js";
import { ACCESS } from "./botTeam.js";
import { face } from "./botEditor.js";
import { environmentFromKey, threadIdFromKey } from "./threadKey.js";

const states = {
  queued: "Na fila", running: "Em andamento", stopping: "Finalizando turno", done: "Concluída",
  failed: "Falhou", waiting: "Precisa de você", interrupted: "Interrompida", cancelled: "Cancelada",
};
const priorities = { normal: "Normal", high: "Alta", low: "Baixa" };
const busy = (job) => ["queued", "running", "stopping"].includes(job.status);
const assignment = (bot, id) => bot.projects.find((a) => a.id === id);
const formatTime = (at) => new Date(at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Local host data is requested only when a desk tab is open. Never poll over a form. */
export function createMissionPanel(doc, { tree, detail, button, request, notice, team, select, selected, save, openThread, discard, onChange, getThreads }) {
  const win = doc.defaultView;
  const h = createBuilder(doc);
  let generation = 0;
  let timer;
  let state;
  let section;
  let currentJob;
  let memoryProject;
  const current = () => team().find((b) => b.id === selected()) ?? team()[0];
  const project = (id) => state.projects.find((p) => p.id === id);
  const label = (text, field) => {
    field.id = uniqueId("team");
    return h("div", { class: "lt-field" }, [h("label", { for: field.id, text }), field]);
  };
  const options = (items, value) => h("select", {}, Object.entries(items).map(([v, text]) => h("option", { value: v, text, selected: v === value })));
  const note = (text) => h("small", { text });
  const check = (text, control) => h("label", { class: "lm-check" }, [control, h("span", { text })]);
  const row = (...items) => h("div", { class: "lt-actions" }, items);
  const available = (bot) => state.projects.filter((p) => assignment(bot, p.id));
  function stop() {
    ++generation;
    win.clearTimeout(timer);
    section = null;
  }
  function failure(error, id) {
    if (id !== generation) return;
    notice(error.message);
  }
  async function update(action, payload, done) {
    const id = generation;
    try {
      const next = await request(action, payload);
      if (id !== generation) return;
      if (next.unchanged) { watch(); return; }
      state = next;
      done();
    } catch (error) { failure(error, id); }
  }
  function botList() {
    tree.replaceChildren(h("h3", { text: "Equipe" }));
    for (const bot of team()) {
      const b = button("", () => {
        if (!discard()) return;
        select(bot.id);
        draw();
      }, "lt-node");
      b.setAttribute("aria-current", String(bot.id === current()?.id));
      const n = available(bot).length;
      b.append(face(doc, bot), h("span", { class: "lt-identity" }, [
        h("strong", { text: bot.name }), note(n === 1 ? "1 projeto" : `${n} projetos`),
      ]));
      tree.append(b);
    }
  }
  function projectForm(bot) {
    const fields = new Map();
    const search = h("input", { type: "search", placeholder: "Buscar projeto", "aria-label": "Buscar projeto" });
    const active = getThreads().find((t) => t.current && environmentFromKey(t.key) === state.environmentId);
    let register;
    if (active) {
      const title = h("input", { type: "text", maxlength: 120, value: active.projectKey || "", placeholder: "Nome do projeto" });
      const submit = button("Incluir projeto aberto", async () => {
        if (!title.value.trim()) return title.focus();
        if (!discard()) return;
        submit.disabled = true;
        await update("register", { threadId: threadIdFromKey(active.key), environmentId: state.environmentId, title: title.value.trim() }, () => {
          draw();
          notice("Projeto incluído. Selecione o bot e salve as permissões.");
        });
        submit.disabled = false;
      });
      title.setAttribute("data-lm-picker", "");
      register = h("details", { class: "lm-register" }, [
        h("summary", { text: "Não encontrou o projeto aberto?" }),
        note(`Usar o projeto da conversa “${active.title}”.`), label("Nome do projeto", title), submit,
      ]);
    }
    const list = h("div", { class: "lm-assignments" });
    const count = note("");
    const refresh = () => {
      const n = [...fields.values()].filter((f) => f.enabled.checked).length;
      count.textContent = `${n} de ${fields.size} selecionados`;
    };
    const projects = [...state.projects, ...bot.projects.filter((a) => !project(a.id))];
    projects.sort((a, b) => Number(!!assignment(bot, b.id)) - Number(!!assignment(bot, a.id)) || a.title.localeCompare(b.title));
    for (const p of projects) {
      const saved = assignment(bot, p.id);
      const enabled = h("input", { type: "checkbox", checked: !!saved });
      const access = options(ACCESS, saved?.permission || "direct");
      const role = h("textarea", { rows: 2, maxlength: 600, placeholder: "Ex. Revisar mudanças no módulo de pagamentos." });
      role.value = saved?.responsibility ?? "";
      const inner = h("div", { class: "lm-config", hidden: !saved }, [label("Comunicação", access), label("Responsabilidade neste projeto", role)]);
      const box = h("div", { class: "lm-project" }, [
        check(p.title + (project(p.id) ? "" : " (indisponível)"), enabled), inner,
      ]);
      fields.set(p.id, { enabled, access, role, box, title: p.title });
      enabled.addEventListener("change", () => { inner.hidden = !enabled.checked; refresh(); });
      list.append(box);
    }
    refresh();
    search.addEventListener("input", () => {
      for (const f of fields.values()) f.box.hidden = !f.title.toLowerCase().includes(search.value.trim().toLowerCase());
    });
    const apply = button("Salvar projetos", () => {
      const projects = [...fields].filter(([, f]) => f.enabled.checked).map(([id, f]) => ({
        id, title: f.title, permission: f.access.value, responsibility: f.role.value.trim(),
      }));
      save({ ...bot, projects });
    }, "lt-primary");
    detail.append(h("h3", { text: `Projetos de ${bot.name}` }),
      note("A comunicação vale para novas missões. As permissões de arquivos e comandos continuam sob controle do T3."));
    if (register) detail.append(register);
    detail.append(search, list, h("div", { class: "lt-actions lt-save" }, [count, apply]));
  }

  function newMission(bot, preset) {
    const projects = available(bot);
    const subject = h("textarea", { name: "mission", rows: 4, required: true, maxlength: 4000,
      placeholder: "Qual é o resultado esperado? Especifique o que precisa de aprovação." });
    const priority = options(priorities, preset?.priority || "normal");
    const turns = options({ 1: "1 · Individual", 3: "3 · Uma consulta", 5: "5 · Equipe", 9: "9 · Equipe ampliada" }, "3");
    const worktree = h("input", { type: "checkbox", checked: preset?.worktree });
    const reviewer = h("select");
    const reviewField = label("Revisão em três turnos", reviewer);
    const list = h("div", { class: "lm-picks" });
    const choices = projects.map((p) => {
      const input = h("input", { type: "checkbox", value: p.id, checked: p.id === preset?.projectId || (!preset && projects.length === 1) });
      list.append(check(p.title, input));
      return input;
    });
    const summary = note("");
    const permissionHint = note("Para colaborar, permita que o responsável chame outros bots e que um colega responda no mesmo projeto.");
    let preferredTurns = turns.value;
    const contacts = h("div", { class: "lm-contacts" });
    const launch = h("button", { type: "submit", class: "lt-primary" });
    const ids = () => choices.filter((c) => c.checked).map((c) => c.value);
    function refresh() {
      const picked = ids();
      const eligible = (id) => assignment(bot, id)?.permission === "coordinate"
        && team().some((m) => m.id !== bot.id && ["respond", "coordinate"].includes(assignment(m, id)?.permission));
      const hasPeers = picked.some(eligible);
      turns.disabled = !hasPeers;
      turns.value = hasPeers ? preferredTurns : "1";
      permissionHint.hidden = !picked.length || hasPeers;
      const previous = reviewer.value;
      const common = team().filter((m) => m.id !== bot.id && picked.length && picked.every((id) =>
        assignment(bot, id)?.permission === "coordinate" && ["respond", "coordinate"].includes(assignment(m, id)?.permission)));
      reviewer.replaceChildren(h("option", { value: "", text: "Deixar o responsável decidir" }),
        ...common.map((m) => h("option", { value: m.id, text: m.name, selected: m.id === previous })));
      reviewField.hidden = !common.length || turns.value === "1";
      if (reviewField.hidden) reviewer.value = "";
      let total = 0;
      contacts.replaceChildren();
      for (const id of picked) {
        const canAsk = assignment(bot, id)?.permission === "coordinate";
        const peers = canAsk ? team().filter((m) => m.id !== bot.id && ["respond", "coordinate"].includes(assignment(m, id)?.permission)) : [];
        total += reviewer.value ? 3 : peers.length ? Number(turns.value) : 1;
        const teammates = reviewer.value ? `${bot.name} → ${reviewer.selectedOptions[0].textContent} → ${bot.name}`
          : peers.length && turns.value !== "1" ? peers.map((m) => m.name).join(", ") : "Individual";
        contacts.append(h("div", {}, [h("strong", { text: project(id).title }), note(teammates)]));
      }
      const overLimit = picked.length > state.projectLimit;
      const capacity = picked.length > state.parallel ? ` Até ${state.parallel} projetos em paralelo. Os demais ficam na fila.` : "";
      summary.textContent = overLimit ? `Selecione até ${state.projectLimit} projetos por missão.`
        : !picked.length ? "Selecione os projetos para calcular o limite de turnos."
        : `Até ${total} ${total === 1 ? "turno" : "turnos"} da cota do provedor. Cada projeto tem sua própria conversa.${capacity}`;
      launch.disabled = !picked.length || overLimit;
      launch.textContent = picked.length > 1 ? `Iniciar em ${picked.length} projetos` : "Iniciar missão";
    }
    refresh();
    list.addEventListener("change", refresh);
    turns.addEventListener("change", () => { preferredTurns = turns.value; refresh(); });
    reviewer.addEventListener("change", refresh);
    const form = h("form", { class: "lt-form" }, [
      h("h3", { text: `Nova missão para ${bot.name}` }),
      label("Objetivo", subject), h("h4", { text: "Projetos" }), list,
      h("div", { class: "lt-pair" }, [label("Prioridade", priority), label("Limite por projeto", turns)]),
      reviewField, permissionHint, contacts,
      check("Usar uma worktree por bot a partir de HEAD", worktree),
      note("Em worktrees, os bots usam cópias Git independentes. Alterações locais não salvas em commits ficam de fora."),
      h("div", { class: "lt-actions lt-save" }, [summary, launch]),
    ]);
    let requestId;
    form.addEventListener("input", () => { requestId = null; });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (launch.disabled || !subject.value.trim()) return;
      const id = generation;
      requestId ??= Array.from(win.crypto.getRandomValues(new Uint32Array(4))).map((n) => n.toString(16).padStart(8, "0")).join("");
      const projectIds = ids();
      const limit = turns.disabled ? 1 : Number(turns.value);
      // Send only the profiles and assignments involved, never links to manual chats or other projects.
      const participants = team().flatMap(({ id, name, manager, role, instructions, provider, model, projects }) => {
        const assigned = projects.filter((p) => projectIds.includes(p.id) && (id === bot.id ||
          (limit > 1 && (!reviewer.value || reviewer.value === id) && assignment(bot, p.id)?.permission === "coordinate" && p.permission !== "direct")));
        return assigned.length ? [{ id, name, manager, role, instructions, provider, model, projects: assigned }] : [];
      });
      const payload = {
        requestId, owner: bot.id, team: participants, subject: subject.value.trim(), priority: priority.value, projectIds,
        limit, reviewer: reviewer.value, worktree: worktree.checked,
      };
      launch.disabled = true;
      await update("launch", payload, () => {
        currentJob = state.jobs.find((j) => j.requestId === payload.requestId)?.id;
        onChange("activity");
        section = "activity";
        draw();
      });
      if (id === generation) launch.disabled = false;
    });
    detail.append(form);
  }
  function notes(bot) {
    const projects = available(bot);
    if (!projects.some((p) => p.id === memoryProject)) memoryProject = projects[0].id;
    const picker = options(Object.fromEntries(projects.map((p) => [p.id, p.title])), memoryProject);
    picker.setAttribute("data-lm-picker", "");
    picker.addEventListener("change", () => {
      if (!discard()) { picker.value = memoryProject; return; }
      memoryProject = picker.value;
      draw();
    });
    detail.append(h("h3", { text: `Memória de ${bot.name}` }), label("Projeto", picker));
    for (const personal of [false, true]) {
      const text = h("textarea", { rows: 3, maxlength: 4000 });
      text.value = state.memory[personal ? `${memoryProject}/${bot.id}` : memoryProject] || "";
      const title = personal ? "Notas individuais do bot" : "Compartilhada com os bots deste projeto";
      detail.append(label(title, text),
        button(personal ? "Salvar notas individuais" : "Salvar memória compartilhada", () => {
          update("remember", { projectId: picker.value, botId: personal ? bot.id : null, text: text.value }, () => {
            notice("Memória salva. Os próximos turnos receberão as novas instruções.");
            onChange(section);
          });
        }));
    }
    detail.append(note("As notas entram no contexto das próximas mensagens. Não inclua senhas, tokens ou chaves."));
    const sessions = state.sessions.filter((s) => s.projectId === memoryProject && s.botId === bot.id);
    if (sessions.length) {
      detail.append(h("h4", { text: "Conversas de execução" }));
      for (const s of sessions) detail.append(button(s.worktree ? "Abrir worktree no T3" : "Abrir conversa no T3", () => openThread(`${state.environmentId}:${s.threadId}`), "lt-link"));
      detail.append(button("Usar contexto novo na próxima missão", () => {
        if (win.confirm("Desvincular as conversas de execução deste bot neste projeto? O histórico continuará no T3."))
          update("reset", { projectId: memoryProject, botId: bot.id }, () => draw());
      }));
    }
  }

  function activity() {
    const job = state.jobs.find((j) => j.id === currentJob) ?? state.jobs[0];
    tree.replaceChildren(h("div", { class: "lt-title" }, [h("h3", { text: "Missões" }), button("Atualizar", () => open("activity"), "lt-link")]));
    for (const item of state.jobs) {
      const choose = button("", () => { currentJob = item.id; draw(); }, "lm-job");
      choose.setAttribute("aria-current", String(item.id === job.id));
      choose.append(note(project(item.projectId)?.title || "Projeto indisponível"),
        h("strong", { text: item.subject }), note(`${item.name} · ${states[item.status]}`));
      tree.append(choose);
    }
    if (!job) {
      detail.append(h("h3", { text: "Sua primeira missão" }), h("p", { text: "Escolha um responsável, selecione os projetos e acompanhe aqui as conversas da equipe." }),
        button("Nova missão", () => open("missions"), "lt-primary"));
      return;
    }
    currentJob = job.id;
    detail.append(h("div", { class: "lt-title" }, [h("h3", { text: project(job.projectId)?.title || "Projeto indisponível" }),
      h("strong", { class: "lm-state", "data-state": job.status, text: states[job.status] })]),
      note(`${formatTime(job.created)} · Prioridade ${priorities[job.priority].toLowerCase()} · ${job.turns}/${job.limit} turnos`),
      h("p", { class: "lt-brief", text: job.subject }));
    if (job.note) detail.append(h("p", { class: "lm-note", text: job.note }));
    const actions = row();
    if (job.lastThread) actions.append(button("Abrir no T3", () => openThread(`${state.environmentId}:${job.lastThread}`)));
    if (busy(job)) {
      if (job.status !== "stopping") actions.append(button(job.status === "queued" ? "Cancelar missão" : "Parar após o turno", () =>
        update("cancel", { id: job.id }, () => draw()), "lt-danger"));
    } else if (team().some((m) => m.id === job.owner && assignment(m, job.projectId))) {
      actions.append(button("Enviar continuação", () => {
        select(job.owner);
        section = "missions";
        onChange(section);
        draw(job);
      }));
    }
    detail.append(actions, h("h4", { text: "Conversa da equipe" }));
    for (const msg of job.events) {
      const header = h("div", { class: "lt-title" }, [h("strong", { text: `${msg.from} → ${msg.to}` }), note(formatTime(msg.at))]);
      if (msg.threadId) header.append(button("Ver no T3", () => openThread(`${state.environmentId}:${msg.threadId}`), "lt-link"));
      detail.append(h("article", { class: "lm-event" }, [header, h("p", { class: "lt-brief", text: msg.text })]));
    }
    if (job.active) detail.append(h("div", { role: "status", text: `${job.active} está trabalhando…` }));
  }

  function watch() {
    if (!state.jobs.some(busy)) return;
    const id = generation;
    timer = win.setTimeout(async () => {
      if (id !== generation || !detail.isConnected) return;
      if (doc.hidden) { watch(); return; }
      const before = JSON.stringify(state.jobs);
      await update("status", { ifRevision: state.revision }, () => {
        if (before !== JSON.stringify(state.jobs)) {
          const scroll = [tree.scrollTop, detail.scrollTop];
          const focused = doc.activeElement;
          const buttons = [...tree.querySelectorAll("button"), ...detail.querySelectorAll("button")];
          const index = buttons.indexOf(focused);
          draw();
          tree.scrollTop = scroll[0];
          detail.scrollTop = scroll[1];
          if (index >= 0) [...tree.querySelectorAll("button"), ...detail.querySelectorAll("button")][index]?.focus({ preventScroll: true });
        } else watch();
      });
    }, 2500);
  }
  function draw(preset) {
    win.clearTimeout(timer);
    generation++;
    onChange(section);
    notice("");
    tree.classList.add("lm-side");
    detail.replaceChildren();
    detail.scrollTop = 0;
    if (section === "activity") {
      activity();
      watch();
      return;
    }
    botList();
    const bot = current();
    if (!bot) {
      detail.append(h("h3", { text: "Crie primeiro um bot na aba Equipe." }));
    } else if (section === "projects") projectForm(bot);
    else if (!available(bot).length) {
      detail.append(h("h3", { text: `${bot.name} ainda não tem projetos` }),
        button("Escolher projetos", () => open("projects"), "lt-primary"));
    } else if (section === "missions") newMission(bot, preset);
    else notes(bot);
  }

  async function open(next) {
    if (!discard()) return;
    stop();
    section = next;
    const id = generation;
    onChange(section);
    tree.replaceChildren();
    detail.replaceChildren(h("p", { text: "Conectando à equipe local…" }));
    notice("");
    try {
      const data = await request("status", {});
      if (id !== generation) return;
      state = data;
      draw();
    } catch (err) {
      if (id !== generation) return;
      detail.replaceChildren(h("h3", { text: "Serviço de equipe indisponível" }),
        h("p", { text: err.message }), button("Reconectar", () => open(next)));
    }
  }
  return { open, stop };
}
