import { propsOf } from "./componentProps.js";
import { STORAGE_KEYS, T3_SELECTORS as T } from "./config.js";
import { createKeyStore } from "./storage.js";
import { readRowTitle } from "./sidebar.js";
import { threadKeyFromPath, threadPath } from "./threadKey.js";
import { parseRowStatus, requestKind } from "./threadStatus.js";
import { FACES } from "./captainSprites.js";

export { FACES };
// The first four faces and first five colors preserve the choices made in v0.35.
export const COLORS = ["Jade", "Azul", "Violeta", "Coral", "Âmbar", "Laranja", "Índigo", "Ciano", "Rosa", "Verde", "Lima", "Cinza"];
const validId = (id) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const validKey = (key) => typeof key === "string" && /^[\w-]+:[\w.:~-]+$/.test(key)
  && key.length <= 400 && threadKeyFromPath(threadPath(key)) === key && !key.endsWith(":.") && !key.endsWith(":..");
const bounded = (text, size) => typeof text === "string" ? text.slice(0, size).trim() : "";
const index = (n, choices) => Number.isInteger(n) && choices[n] ? n : 0;

export function normalizeCaptains(value) {
  const byGroup = new Map();
  for (const item of Array.isArray(value) ? value : []) {
    if (!validId(item?.id) || !validKey(item.key)) continue;
    byGroup.set(item.id, {
      id: item.id, key: item.key, name: bounded(item.name, 120),
      alias: bounded(item.alias, 32),
      face: index(item.face, FACES), color: index(item.color, COLORS),
      mission: bounded(item.mission, 600), notes: bounded(item.notes, 4000),
    });
  }
  return Array.from(byGroup.values());
}

export const AREAS = { game: "Jogo", oss: "Open source", product: "Produto" };
export const STAGES = { review: "Em revisão", doing: "Em andamento", next: "A seguir", done: "Concluída" };

// An explicit, local planning record. Never copy chat history or a whole T3 row.
export function normalizeDeliveries(value) {
  const records = new Map();
  for (const item of Array.isArray(value) ? value : []) {
    if (!validId(item?.id) || typeof item.area !== "string" || typeof item.stage !== "string" ||
        !Object.hasOwn(AREAS, item.area) || !Object.hasOwn(STAGES, item.stage)) continue;
    const title = bounded(item.title, 140);
    const project = bounded(item.project, 100);
    if (title && project) records.set(item.id, {
      id: item.id, area: item.area, project, title, stage: item.stage,
      criteria: bounded(item.criteria, 800), key: validKey(item.key) ? item.key : "",
    });
  }
  return [...records.values()];
}

// Separate from appearance backups.
export const createCaptainStore = (area, changed) => ({
  ...createKeyStore(area, changed, STORAGE_KEYS.captains, normalizeCaptains),
  view: createKeyStore(area, changed, STORAGE_KEYS.captainView, (value) =>
    ["original", "captains"].includes(value) ? value : null),
  motion: createKeyStore(area, changed, STORAGE_KEYS.captainMotion, (value) => value !== false),
  deliveries: createKeyStore(area, changed, STORAGE_KEYS.deliveries, normalizeDeliveries),
});

export function outlineId(key) {
  const match = /^group:([a-z]+):(.+)$/.exec(key);
  return match && validId(match[2]) ? { section: match[1], id: match[2] } : null;
}

function activity(thread) {
  const status = thread.session?.status ?? thread.status;
  if (thread.waitingForInput || thread.pendingRequestCount > 0) return "attention";
  if (["running", "starting", "preparing", "queued"].includes(status)) return "working";
  if (status === "waiting") return "waiting";
  if (status === "failed") return "failed";
  return "idle";
}

function readMember(row, key, section, known) {
  const title = readRowTitle(row).title || known?.title || "Sem título";
  const ariaLabel = row.getAttribute("aria-label") || "";
  const parsed = parseRowStatus(ariaLabel, title);
  const busy = row.getAttribute("aria-busy") === "true" || section === "working";
  // T3 can keep aria-busy on while the agent is asking for approval.
  const status = parsed !== "idle" ? parsed : known?.status === "attention" ? "attention"
    : busy ? "working" : known?.status ?? "idle";
  const suffix = ariaLabel.startsWith(title + ", ") ? ariaLabel.slice(title.length + 2) : "";
  const project = parsed === "idle" ? suffix : suffix.split(", ").slice(1).join(", ");
  return { key, row, title, section, status, project, request: requestKind({ title, ariaLabel }) };
}

export function workQueues(threads, deliveries) {
  const attention = [];
  const running = [];
  for (const item of threads.values()) {
    if (item.status === "attention" || item.status === "failed") attention.push(item);
    else if (item.status === "working" || item.status === "waiting") running.push(item);
  }
  const reviews = deliveries.filter((d) => d.stage === "review");
  return { attention, running, reviews, openCount: deliveries.filter((d) => d.stage !== "done").length };
}

// Use only metadata T3 has loaded. A collapsed section on desktop still exposes
// its outline. The isolated extension world falls back to the native DOM rows.
export function readGroups(doc, captains = [], collectThreads = false) {
  const groups = new Map();
  const membership = new Map();
  const threads = new Map();
  const groupFor = (id) => {
    if (!groups.has(id)) groups.set(id, { id, name: "", headers: [], members: new Map(), partial: false });
    return groups.get(id);
  };
  for (const inner of doc.querySelectorAll(T.sidebarInner)) {
    for (const header of inner.querySelectorAll(T.groupHeader)) {
      const outline = outlineId(header.dataset.sidebarRow);
      if (!outline || header.closest("[inert]")) continue;
      const { id, section } = outline;
      const group = groupFor(id);
      group.headers.push(header);
      const data = propsOf(header, (p) => p.outline?.id === header.dataset.sidebarRow)?.outline;
      group.name ||= header.querySelector(T.groupLabel)?.textContent?.trim() || data?.group?.name || "";
      group.partial ||= Boolean(data?.partial);
      if (!Array.isArray(data?.members)) continue;
      for (const thread of data.members) {
        if (!thread?.environmentId || !thread.id || thread.archivedAt || (thread.group && thread.group.id !== id)) continue;
        const key = thread.environmentId + ":" + thread.id;
        if (!validKey(key)) continue;
        group.members.set(key, { key, title: thread.title || "Sem título", status: activity(thread), section });
        membership.set(key, id);
      }
    }
    for (const row of inner.querySelectorAll(T.sidebarRow)) {
      const key = row.dataset.sidebarRow;
      const parent = outlineId(row.dataset.sidebarParent);
      if (!parent) {
        // Project folders and the search view can omit the outline.
        if (row.closest("[inert]")) continue;
        if (collectThreads && validKey(key) && row.closest(T.threadItem)?.dataset.threadItem === key) {
          const section = row.closest(T.threadItem).dataset.sidebarSection || row.dataset.sidebarParent?.split(":")[1];
          if (!["settled", "snoozed"].includes(section)) {
            threads.set(key, readMember(row, key, section));
          }
        }
        if (!captains.some((c) => c.key === key)) continue;
        const thread = propsOf(row, (p) => p.thread && typeof p.thread === "object" && "group" in p.thread)?.thread;
        if (thread && thread.environmentId + ":" + thread.id === key) membership.set(key, thread.group?.id ?? null);
        continue;
      }
      if (!validKey(key) || row.closest("[inert]") || row.closest(T.threadItem)?.dataset.threadItem !== key) continue;
      membership.set(key, parent.id);
      const group = groupFor(parent.id);
      group.members.set(key, readMember(row, key, parent.section, group.members.get(key)));
    }
  }
  for (const group of groups.values()) {
    for (const [key, member] of group.members) {
      if (membership.get(key) !== group.id) group.members.delete(key);
      else if (collectThreads && !["settled", "snoozed"].includes(member.section)) {
        threads.set(key, { ...member, groupName: group.name });
      }
    }
  }
  return { groups, membership, threads };
}

export function captainStatus(group) {
  const states = new Set();
  for (const member of group.members.values()) {
    if (member.section !== "settled" && member.section !== "snoozed") states.add(member.status);
  }
  return ["attention", "failed", "waiting", "working"].find((key) => states.has(key)) ?? "idle";
}
