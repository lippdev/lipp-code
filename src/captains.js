import { T3_SELECTORS as T } from "./config.js";
import { createBuilder, syncAttr } from "./dom.js";
import { COLORS, FACES, captainStatus, normalizeCaptains, outlineId, readGroups, workQueues } from "./captainModel.js";
import { captainPortrait, createCaptainPanel, states } from "./captainPanel.js";
import { createCaptainShelf } from "./captainShelf.js";
import { createCaptainWork } from "./captainWork.js";
import { routerNavigate } from "./assistantHome.js";
import { threadPath, threadKeyFromPath } from "./threadKey.js";
import { routePath } from "./route.js";

export function createCaptains({ doc, win, store, demo }) {
  const h = createBuilder(doc);
  let saved = [];
  let active = false;
  let unsubscribe;
  let unsubscribeView;
  let unsubscribeMotion;
  let unsubscribeDeliveries;
  let deliveries = [];
  let view = null;
  let animate = true;
  let menu;
  let replay;
  let saving = false;
  let decorated = false;
  const controller = new win.AbortController();
  const capture = { capture: true, signal: controller.signal };
  const snapshot = (collectThreads = false) => {
    const { groups, membership, threads } = readGroups(doc, saved, collectThreads);
    const captains = saved.map((item) => ({
      ...item, name: groups.get(item.id)?.name || item.name,
      moved: membership.has(item.key) && membership.get(item.key) !== item.id,
    }));
    return { groups, captains, threads, deliveries, queues: collectThreads ? workQueues(threads, deliveries) : null };
  };

  function go(key, group) {
    const row = group?.members.get(key)?.row;
    if (row?.isConnected && !row.closest("[hidden],[inert]")) row.click();
    else routerNavigate(win, threadPath(key));
  }

  async function update(id, entry, previousKey) {
    if (saving) throw new Error("Aguarde a alteração anterior.");
    saving = true;
    try {
      const current = await store.load();
      if (current.find((c) => c.id === id)?.key !== previousKey) {
        saved = current;
        throw new Error("O capitão mudou. Abra o painel novamente.");
      }
      const others = current.filter((c) => c.id !== id);
      if (others.some((c) => c.key === entry?.key)) {
        throw new Error("Este chat é capitão de outro grupo. Remova o vínculo anterior em Configurações → Lipp Code.");
      }
      const next = !entry ? others : normalizeCaptains(previousKey
        ? current.map((c) => c.id === id ? entry : c)
        : [...others, entry]);
      if (entry && !next.some((c) => c.id === id)) throw new Error("Identificador de grupo ou chat inválido.");
      saved = await store.save(next);
      sync();
    } finally {
      saving = false;
    }
  }

  function toggle(header) {
    replay = new win.MouseEvent("click", { bubbles: true });
    try { header.dispatchEvent(replay); } finally { replay = null; }
  }
  function getView() {
    return view || (saved.length ? "captains" : "original");
  }
  async function changeView(next) {
    try {
      view = await store.view.save(next);
      sync();
      return true;
    } catch {
      panel.error("Não foi possível salvar a visão da barra lateral.");
      return false;
    }
  }
  function assignment(id, key, group) {
    const palette = [0, 3, 2, 5, 4, 1];
    const faces = [1, 4, 3, 5, 6, 7];
    const n = saved.length;
    return { id, key, name: group.name, color: palette[n] ?? n % COLORS.length, face: faces[n] ?? n % FACES.length };
  }
  async function assign(id, key) {
    const group = snapshot().groups.get(id);
    if (!group?.members.has(key)) throw new Error("Este chat saiu do grupo.");
    await update(id, assignment(id, key, group));
  }
  const motion = {
    enabled: () => animate,
    async set(value) {
      animate = await store.motion.save(value);
      sync();
    },
  };
  async function saveDelivery(before, after) {
    const current = await store.deliveries.load();
    if (!active || demo()) return;
    const existing = current.find((d) => d.id === (before ?? after).id) ?? null;
    if (JSON.stringify(existing) !== JSON.stringify(before)) {
      deliveries = current;
      sync();
      throw new Error("Essa entrega mudou em outra janela. Abra de novo para ver a versão atual.");
    }
    const next = !before ? [after, ...current] : !after ? current.filter((d) => d.id !== before.id)
      : current.map((d) => d.id === before.id ? after : d);
    deliveries = await store.deliveries.save(next);
    sync();
  }
  const panel = createCaptainPanel({ doc, win, snapshot, update, go, toggle, assign, getView, changeView, motion });
  const work = createCaptainWork({ doc, win, snapshot, go, save: saveDelivery });
  const shelf = createCaptainShelf({ doc, snapshot, go, panel, work, changeView });

  function clear() {
    decorated = false;
    for (const face of doc.querySelectorAll("[data-lipp-portrait]")) face.remove();
    for (const header of doc.querySelectorAll("[data-lipp-lead]")) header.removeAttribute("data-lipp-lead");
  }

  function sync() {
    if (!active) return;
    if (demo()) {
      dismiss();
      panel.close();
      work.close();
      shelf.detach();
      if (decorated) clear();
      return;
    }
    if (!saved.length && !panel.visible() && !view && !doc.querySelector(T.groupHeader)) {
      work.close();
      shelf.detach();
      if (decorated) clear();
      return;
    }
    const state = snapshot(getView() === "captains");
    const marked = new Set();
    const current = threadKeyFromPath(routePath(win));
    const grid = shelf.sync(getView(), state, current, animate);
    if (grid) work.refresh(state);
    else work.close();
    for (const captain of state.captains) {
      const group = state.groups.get(captain.id);
      if (!group || captain.moved) continue;
      const status = captainStatus(group);
      for (const header of group.headers) {
        marked.add(header);
        syncAttr(header, "data-lipp-lead", current === captain.key ? "current" : "ready");
        const signature = [captain.face, captain.color, status].join("-");
        const old = header.querySelector("[data-lipp-portrait]");
        if (grid) {
          old?.remove();
          continue;
        }
        if (old?.dataset.lippPortrait === signature) continue;
        const face = captainPortrait(doc, captain, { status, original: true });
        face.dataset.lippPortrait = signature;
        face.title = [states[status], "Abrir capitão", "Botão direito para gerenciar"].filter(Boolean).join(" · ");
        old?.remove();
        // A single owned decoration. Keep the native disclosure, icon, name and count.
        const label = header.querySelector(T.groupLabel);
        if (label) label.after(face);
        else header.append(face);
      }
    }
    for (const header of doc.querySelectorAll("[data-lipp-lead]")) {
      if (!marked.has(header)) {
        header.querySelector("[data-lipp-portrait]")?.remove();
        header.removeAttribute("data-lipp-lead");
      }
    }
    decorated = marked.size > 0;
    panel.refresh(state);
  }

  function dismiss() {
    const previous = menu;
    menu = null;
    previous?.remove();
  }

  function popup(row, event, actions) {
    dismiss();
    const rect = row.getBoundingClientRect();
    const x = event.clientX || rect.left + 16;
    const y = event.clientY || rect.bottom;
    const box = h("div", { class: "lipp-c-menu", role: "menu", "aria-label": "Capitão e conversa" });
    const add = (text, action) => {
      const btn = h("button", { type: "button", role: "menuitem", text });
      btn.onclick = async () => {
        dismiss();
        if (!active || demo() || !row.isConnected) return;
        try { await action(); } catch (err) { if (active && !demo()) panel.error(err.message); }
      };
      box.append(btn);
    };
    for (const [label, action] of actions) add(label, action);
    add("Mais ações do T3", () => {
      // Let T3 build its own Windows or web menu for the same row.
      replay = new win.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 });
      try { row.dispatchEvent(replay); } finally { replay = null; }
    });
    menu = box;
    doc.body.append(box);
    box.style.left = Math.max(6, Math.min(x, win.innerWidth - box.offsetWidth - 6)) + "px";
    box.style.top = Math.max(6, Math.min(y, win.innerHeight - box.offsetHeight - 6)) + "px";
    box.onkeydown = (e) => {
      if (e.key === "Escape") { dismiss(); row.focus(); }
      else if (e.key === "Tab") { dismiss(); return; }
      else if (["ArrowUp", "ArrowDown"].includes(e.key)) {
        const buttons = Array.from(box.children);
        const offset = e.key === "ArrowDown" ? 1 : -1;
        buttons[(buttons.indexOf(doc.activeElement) + offset + buttons.length) % buttons.length].focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    box.firstElementChild.focus({ preventScroll: true });
  }

  function context(event) {
    if (event === replay || event.shiftKey || event.ctrlKey || event.metaKey || demo()) return;
    const row = event.target?.closest?.(T.groupedRow + ", " + T.groupHeader);
    if (!row || !row.closest(T.sidebarInner) || row.closest("[inert]") || event.target.closest("input,textarea,[contenteditable=true]")) return;
    const header = row.matches(T.groupHeader);
    const { id } = outlineId(header ? row.dataset.sidebarRow : row.dataset.sidebarParent) ?? {};
    if (!id) return;
    const { groups, captains, threads } = snapshot(getView() === "captains");
    const group = groups.get(id);
    const captain = captains.find((c) => c.id === id);
    const key = row.dataset.sidebarRow;
    if (header ? !captain : group?.members.get(key)?.row !== row) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const actions = [];
    if (!header && captain?.key !== key) {
      actions.push([captain ? "Trocar capitão por este chat" : "Definir como capitão", async () => {
        const latest = snapshot().groups.get(id);
        if (latest?.members.get(key)?.row !== row) return;
        if (captain) return panel.replace(captain, assignment(id, key, latest), latest.members.get(key).title);
        await assign(id, key);
        if (active && !demo()) panel.open(id);
      }]);
    }
    if (captain) {
      if (!captain.moved) actions.push(["Abrir capitão", () => go(captain.key, group)]);
      actions.push(["Gerenciar capitão", () => panel.open(id)]);
    }
    if (!header && threads.has(key)) {
      actions.push(["Acompanhar entrega", () => work.add(key)]);
    }
    popup(row, event, actions);
  }

  function click(event) {
    if (event === replay || event.button || event.shiftKey || event.ctrlKey || event.metaKey || demo()) return;
    const header = event.target?.closest?.(T.groupHeader);
    if (!header || header.closest("[inert]") || !header.closest(T.sidebarInner)) return;
    const id = outlineId(header.dataset.sidebarRow)?.id;
    if (!id || !saved.some((c) => c.id === id)) return;
    const arrow = header.firstElementChild;
    // T3 handles the arrow and the padding around it.
    if (arrow?.matches("svg") && arrow.contains(event.target)) return;
    if (event.target === header && event.detail) {
      const box = header.getBoundingClientRect();
      if (Math.min(Math.abs(event.clientX - box.left), Math.abs(event.clientX - box.right)) < 24) return;
    }
    const { captains, groups } = snapshot();
    const captain = captains.find((c) => c.id === id);
    if (!captain || captain.moved) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.altKey) panel.open(id);
    else go(captain.key, groups.get(id));
  }

  return {
    async start() {
      active = true;
      clear();
      [saved, view, animate, deliveries] = await Promise.all([
        store.load().catch(() => []), store.view.load().catch(() => null), store.motion.load().catch(() => true),
        store.deliveries.load().catch(() => []),
      ]);
      unsubscribe = store.subscribe((list) => { saved = list; sync(); });
      unsubscribeView = store.view.subscribe((next) => { view = next; sync(); });
      unsubscribeMotion = store.motion.subscribe((next) => { animate = next; sync(); });
      unsubscribeDeliveries = store.deliveries.subscribe((next) => { deliveries = next; sync(); });
      doc.addEventListener("contextmenu", context, capture);
      doc.addEventListener("click", click, capture);
      doc.addEventListener("pointerdown", (e) => { if (!menu?.contains(e.target)) dismiss(); }, capture);
      doc.addEventListener("scroll", (e) => { if (menu && !menu.contains(e.target)) dismiss(); }, capture);
      win.addEventListener("blur", dismiss, { signal: controller.signal });
      doc.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.altKey && e.target?.matches?.(T.groupHeader)) click(e);
        if (e.key === " " && e.target?.matches?.("[data-lipp-lead]")) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!e.repeat) toggle(e.target);
        }
      }, capture);
      sync();
    },
    directory() { if (!demo()) panel.open(); },
    sync,
    stop() {
      active = false;
      unsubscribe?.();
      unsubscribeView?.();
      unsubscribeMotion?.();
      unsubscribeDeliveries?.();
      controller.abort();
      dismiss();
      panel.close();
      work.close();
      shelf.detach();
      clear();
    },
  };
}
