import { STORAGE_KEYS } from "./config.js";
import { propsOf } from "./componentProps.js";
import { folderLabel } from "./projectProfiles.js";
import { createKeyStore } from "./storage.js";

export const DAY = 86400000;
export const quickFilters = new Map([["all", "Todos os projetos"], ["3d", "Últimos 3 dias"], ["7d", "Últimos 7 dias"]]);

export function normalizePresets(raw) {
  const presets = [];
  const ids = new Set(quickFilters.keys());
  for (const p of Array.isArray(raw?.presets) ? raw.presets : []) {
    if (!p || typeof p.id !== "string" || !/^[\w-]{1,64}$/.test(p.id) || ids.has(p.id)) continue;
    const name = typeof p.name === "string" && p.name.trim().slice(0, 48);
    const projects = Array.isArray(p.projects) ? [...new Set(p.projects.filter(k => typeof k === "string" && k.trim()))] : [];
    if (!name || !projects.length) continue;
    ids.add(p.id);
    presets.push({ id: p.id, name, projects });
  }
  return { active: ids.has(raw?.active) ? raw.active : "all", presets };
}

export const createPresetStore = (area, changed) => createKeyStore(area, changed, STORAGE_KEYS.projectPresets, normalizePresets);

function timestamp(value) {
  const ms = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

// A visit or a rename alone isn't work. Prefer prompts and runs over generic timestamps.
export function activity(thread) {
  const run = thread?.latestRun;
  return Math.max(timestamp(thread?.latestUserMessageAt), timestamp(run?.startedAt), timestamp(run?.completedAt))
    || timestamp(thread?.updatedAt) || timestamp(thread?.createdAt);
}

const ref = (env, id) => env && id ? JSON.stringify([env, id]) : null;
const fold = key => key?.trim().toLowerCase();

// Only read the fields needed for the index. Collapsed folders keep their
// non-rendered threads in hiddenThreads, including those behind "Show more".
export function projectIndex(scan) {
  const projects = new Map();
  const physical = new Map();
  const aliases = new Map();
  const rows = new Map();
  const details = new Map();
  const collapsed = new Map();
  const pinned = new Set();
  function add(key, label, at) {
    if (!key) return;
    const previous = projects.get(key);
    if (previous) previous.at = Math.max(previous.at, at);
    else {
      projects.set(key, { key, label, at });
      const alias = fold(label);
      aliases.set(alias, aliases.has(alias) ? null : key);
    }
  }
  for (const [key, folder] of scan.folders) {
    const props = propsOf(folder.row, p => p.group?.projectKey === key);
    const label = props?.group.displayName || folderLabel(folder.row, key);
    let at = 0;
    for (const thread of props?.hiddenThreads ?? []) {
      at = Math.max(at, activity(thread));
      if (thread.environmentId && thread.id) collapsed.set(thread, key);
    }
    add(key, label, at);
    for (const member of props?.group.memberProjects ?? []) {
      const id = ref(member.environmentId, member.projectId ?? member.id);
      if (id) physical.set(id, key);
    }
  }
  for (const item of scan.threads) {
    const props = propsOf(item.row, p => p.thread?.id && p.thread.environmentId);
    const thread = props?.thread;
    const label = props?.projectDisplayName || item.projectKey;
    const key = item.folderKey || physical.get(ref(thread?.environmentId, thread?.projectId))
      || props?.project?.projectKey || aliases.get(fold(label)) || label;
    rows.set(item, key);
    details.set(item, thread);
    if (key && thread?.projectId && thread.environmentId) physical.set(ref(thread.environmentId, thread.projectId), key);
    if (props?.isPinned || props?.section === "pinned") pinned.add(item);
    if (!key) continue;
    const at = activity(thread) || timestamp(item.row.querySelector("time[datetime]")?.getAttribute("datetime"));
    add(key, label || key, at);
  }
  const resolve = (env, id, label) => physical.get(ref(env, id)) || aliases.get(fold(label)) || label;
  return { projects, rows, details, collapsed, pinned, resolve };
}

export function selection(index, state, now) {
  if (state.active === "all") return null;
  const preset = state.presets.find(p => p.id === state.active);
  if (preset) return new Set(preset.projects);
  const cutoff = now - (state.active === "3d" ? 3 : 7) * DAY;
  return new Set([...index.projects.values()].filter(p => p.at > cutoff && p.at <= now).map(p => p.key));
}

// Intersect with existing profile visibility, without changing the open route.
export function filterProjects(scan, visibility, index, selected) {
  const { hidden } = visibility;
  const visibleParents = new Set();
  const parents = new Set();
  for (const [item, key] of index.rows) {
    if (selected && !selected.has(key)) hidden.add(item.li);
    if (item.parent) {
      parents.add(item.parent);
      if (!hidden.has(item.li)) visibleParents.add(item.parent);
    }
  }
  for (const [key, folder] of scan.folders) {
    if (selected && !selected.has(key)) hidden.add(folder.li);
    if (folder.more && hidden.has(folder.li)) hidden.add(folder.more);
  }
  for (const [id, li] of scan.shelves) {
    if (parents.has(id) && !visibleParents.has(id)) hidden.add(li);
  }
}
