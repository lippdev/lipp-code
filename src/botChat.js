import { face } from "./botEditor.js";
import { briefing, putMember } from "./botTeam.js";
import { createBuilder, icon } from "./dom.js";
import { T3_SELECTORS } from "./config.js";

// T3 starts a new conversation on the first message. Never send on avatar click.
export function createBotChat(doc, { request, store, getTeam, currentProject, openThread, privateMode }) {
  const h = createBuilder(doc);
  const drafts = new Map();
  let dialog;
  let busy = false;
  function close() {
    if (dialog?.open) dialog.close?.();
    dialog?.remove();
    dialog = null;
  }
  async function open(id) {
    const bot = getTeam().find(b => b.id === id);
    if (!bot || privateMode() || busy) return;
    if (bot.thread) return openThread(bot.thread);
    close();
    const draft = drafts.get(id) ?? { text: "", projectId: "" };
    drafts.set(id, draft);
    const heading = h("strong", { text: bot.name });
    const cancel = h("button", { type: "button", "aria-label": "Fechar" }, icon(doc, "x"));
    const status = h("p", { role: "status", text: "Carregando projetos…" });
    const project = h("select", { disabled: true, "aria-label": "Projeto" });
    const input = h("textarea", { rows: "4", maxlength: "24000", placeholder: "Mensagem para " + bot.name, "aria-label": "Mensagem" });
    input.value = draft.text;
    const send = h("button", { type: "submit", disabled: true }, ["Enviar", icon(doc, "arrow-right")]);
    const form = h("form", {}, [
      h("header", {}, [face(doc, bot), heading, cancel]),
      input, status, h("footer", {}, [project, send]),
    ]);
    const view = dialog = h("dialog", { id: "lipp-bot-chat", lang: "pt-BR", "aria-label": "Conversar com " + bot.name }, form);
    doc.body.append(view);
    if (view.showModal) view.showModal();
    else view.setAttribute("open", "");
    input.focus();
    cancel.onclick = () => { if (!busy) close(); };
    view.oncancel = e => { e.preventDefault(); if (!busy) close(); };
    const validate = () => {
      draft.text = input.value;
      draft.projectId = project.value;
      send.disabled = busy || !input.value.trim() || !project.value || project.disabled;
    };
    input.oninput = project.onchange = validate;
    input.onkeydown = e => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!send.disabled) form.requestSubmit();
      }
    };
    if (!request) {
      status.textContent = "A conversa direta requer o serviço local do Lipp Code Desktop.";
      const start = doc.querySelector(T3_SELECTORS.newThreadButton);
      if (start) {
        const native = h("button", { type: "button", text: "Nova conversa no T3" });
        native.onclick = () => { close(); start.click(); };
        form.append(native);
      }
      return;
    }
    async function load() {
      try {
        const data = await request("projects");
        if (dialog !== view) return;
        const allowed = data.projects.filter(p => !bot.projects.length || bot.projects.some(a => a.id === p.id));
        const active = currentProject(data.environmentId);
        const selected = [draft.projectId, active, allowed.length === 1 && allowed[0].id].find(id => allowed.some(p => p.id === id));
        project.replaceChildren(h("option", { value: "", text: "Escolha um projeto", disabled: true }),
          ...allowed.map(p => h("option", { value: p.id, text: p.title })));
        project.value = selected || "";
        project.disabled = !allowed.length;
        status.textContent = allowed.length ? "A primeira mensagem inicia uma conversa no T3 com as instruções do bot." : "Nenhum projeto disponível para este bot.";
        validate();
      } catch (e) {
        if (dialog !== view) return;
        const retry = h("button", { type: "button", text: "Reconectar" });
        retry.onclick = () => { status.textContent = "Conectando…"; load(); };
        status.replaceChildren(e.message, retry);
      }
    }
    form.onsubmit = async e => {
      e.preventDefault();
      validate();
      if (send.disabled || privateMode() || dialog !== view) return;
      busy = send.disabled = input.disabled = project.disabled = cancel.disabled = true;
      status.textContent = "Abrindo conversa…";
      let key;
      try {
        const before = await store.load();
        const peer = before.find(b => b.id === id);
        if (JSON.stringify(peer) !== JSON.stringify(bot)) throw Error("O perfil mudou. Reabra a conversa para atualizar.");
        const assignment = bot.projects.find(p => p.id === draft.projectId);
        const prompt = [briefing(before, bot), assignment?.responsibility, draft.text.trim()].filter(Boolean).join("\n\n");
        const signature = JSON.stringify([draft.projectId, prompt, bot.provider, bot.model]);
        if (draft.signature !== signature) {
          draft.signature = signature;
          draft.requestId = Array.from(doc.defaultView.crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16)).join("-");
        }
        const answer = await request("chat", { projectId: draft.projectId, prompt, requestId: draft.requestId,
          bot: { id, name: bot.name, provider: bot.provider, model: bot.model } });
        if (!answer.threadId || !answer.environmentId) throw Error("O T3 não confirmou a conversa.");
        key = answer.environmentId + ":" + answer.threadId;
        const latest = await store.load();
        const current = latest.find(b => b.id === id);
        if (!current || current.thread) throw Error("Perfil alterado.");
        await store.save(putMember(latest, { ...current, thread: key }));
        drafts.delete(id);
        if (dialog === view && !privateMode()) {
          close();
          openThread(key);
        }
      } catch (err) {
        if (key) {
          drafts.delete(id);
          status.textContent = "Conversa criada, mas o vínculo não foi salvo.";
          send.textContent = "Abrir conversa";
          form.onsubmit = event => { event.preventDefault(); close(); openThread(key); };
          send.disabled = false;
        } else {
          status.textContent = err.message;
          input.disabled = project.disabled = false;
        }
      } finally {
        busy = cancel.disabled = false;
        if (!key) validate();
      }
    };
    await load();
  }
  return { open, close };
}
