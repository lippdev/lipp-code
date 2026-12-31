import { STORAGE_KEYS, T3_SELECTORS } from "./config.js";
import { propsOf } from "./componentProps.js";

export function limitInstance(button) {
  const id = propsOf(button, (p) => p.account?.namedBy?.instanceId)?.account.namedBy.instanceId;
  return typeof id === "string" && !id.includes("@") ? id : null;
}

function pickerProps(doc) {
  const picker = doc.querySelector(T3_SELECTORS.modelPicker);
  const selection = propsOf(picker, p => p.activeInstanceId && Array.isArray(p.instanceEntries));
  if (selection) return selection;
  // T3 can remount the picker without remounting the thread details. The
  // limits section identifies its provider even during that transition.
  const section = doc.querySelector(T3_SELECTORS.threadDetailsUsage);
  const details = propsOf(section, p => p.providerInstanceId && p.environmentId);
  if (!details) return null;
  return { activeInstanceId: details.providerInstanceId, environmentId: details.environmentId, instanceEntries: [] };
}

export function activeProvider(doc) {
  const props = pickerProps(doc);
  return props?.instanceEntries.find(e => e.instanceId === props.activeInstanceId) ?? null;
}

export function activeCodex(doc) {
  const entry = activeProvider(doc);
  return entry?.driverKind === "codex" ? entry : null;
}

export function accountFeed(feed, entry) {
  const accounts = feed?.codex?.accounts ?? [];
  const exact = accounts.filter(a => a.instanceId && a.instanceId === entry?.instanceId);
  const matches = exact.length ? exact : accounts.filter(a => !a.instanceId && a.label && a.label === entry?.displayName?.trim().slice(0, 32));
  const account = matches.length === 1 ? matches[0] : null;
  if (!account?.windows.some(w => w.kind === "weekly" && Number.isFinite(w.usedPercent))) {
    return { ...feed, codex: null, codexSeries: [], readAt: { ...feed?.readAt, codex: null } };
  }
  const history = feed.codexHistory?.find((h) => account.instanceId ? h.instanceId === account.instanceId : !h.instanceId && h.label === account.label);
  return {
    ...feed, selectedLabel: account.label, codexSeries: history?.points ?? [],
    codex: { ...feed.codex, accounts: [{ ...account, plan: "" }] },
  };
}

const WEEK = 7 * 86400000;

// Retain only the limit numbers needed for a chart. A provider snapshot can
// also contain credential metadata, which must never be copied into storage.
function reading(limits, now) {
  if (!Array.isArray(limits?.windows)) return null;
  const windows = [];
  for (const w of limits.windows) {
    if (!["weekly", "session"].includes(w?.kind) || !Number.isFinite(w.usedPercent) || w.usedPercent < 0 || w.usedPercent > 100) continue;
    const reset = Date.parse(w.resetsAt);
    if (w.resetsAt != null && !Number.isFinite(reset)) continue;
    if (Number.isFinite(reset) && reset <= now) continue;
    windows.push({ kind: w.kind, label: w.kind === "weekly" ? "Weekly" : "Session",
      usedPercent: w.usedPercent, durationMins: w.kind === "weekly" ? 10080 : 300,
      resetsAt: Number.isFinite(reset) ? new Date(reset).toISOString() : null });
  }
  return windows.some(w => w.kind === "weekly") ? windows : null;
}

export function createCodexReader(area) {
  const key = STORAGE_KEYS.codexReadings;
  const cache = new Map();
  let pending = Promise.resolve();
  async function restore() {
    if (!area) return;
    const rows = (await area.get(key))?.[key];
    if (!Array.isArray(rows)) return;
    for (const item of rows.slice(-32)) {
      if (typeof item?.id === "string" && Number.isFinite(item.at) && item.at > (cache.get(item.id)?.at ?? 0)) cache.set(item.id, item);
    }
  }
  function remember(id, at, windows) {
    const prior = cache.get(id);
    if (prior && prior.at === at && JSON.stringify(prior.windows) === JSON.stringify(windows)) return;
    cache.delete(id);
    cache.set(id, { id, at, windows });
    if (cache.size > 32) cache.delete(cache.keys().next().value);
    if (area) pending = pending.then(() => area.set({ [key]: [...cache.values()] })).catch(() => {});
  }
  function select(doc, feed, now) {
    const props = pickerProps(doc);
    const instanceId = props?.activeInstanceId;
    const entry = props?.instanceEntries.find(e => e.instanceId === instanceId);
    if (!instanceId || (entry && entry.driverKind !== "codex")) return accountFeed(feed, null);
    const selected = accountFeed(feed, entry ?? { instanceId });

    const id = JSON.stringify([props.environmentId ?? "", instanceId]);
    const saved = cache.get(id);
    const limits = entry?.snapshot?.usageLimits ?? entry?.usageLimits;
    const live = reading(limits, now);
    const page = selected.codex?.accounts[0];
    const checked = Date.parse(limits?.checkedAt);
    const fallback = saved && saved.at > now - WEEK && saved.at <= now ? reading(saved, now) : null;
    const cachedAt = fallback ? saved.at : 0;
    let liveAt = 0;
    if (live) {
      if (Number.isFinite(checked)) liveAt = checked > now - WEEK ? Math.min(checked, now) : 0;
      else liveAt = JSON.stringify(live) === JSON.stringify(fallback) ? cachedAt : now;
    }
    const pageAt = page ? feed.readAt?.codex || Date.parse(page.checkedAt) || 0 : 0;
    const at = Math.max(liveAt, pageAt, cachedAt);
    if (!at) return selected;
    const windows = at === liveAt ? live : at === pageAt ? reading(page, now) : fallback;
    if (!windows) return selected;
    if (!id.includes("@")) remember(id, at, windows);
    const name = entry?.displayName?.trim();
    const label = name && !name.includes("@") ? name.slice(0, 32) : page?.label || "";
    const checkedAt = new Date(at).toISOString();
    return {
      source: "page", ...selected, selectedLabel: label,
      readAt: { ...selected.readAt, codex: at },
      codex: { checkedAt, accounts: [{ id: instanceId, instanceId, label, plan: "", windows, checkedAt }] },
    };
  }
  return { restore, select };
}

// The provider picker receives the same snapshots T3 uses for its own limits.
// Keep only display fields, never the provider's credentials or configuration.
export function gravityFamily(doc) {
  const picker = doc.querySelector(T3_SELECTORS.modelPicker);
  const props = propsOf(picker, p => p.activeInstanceId && Array.isArray(p.instanceEntries));
  const active = props?.instanceEntries.find(e => e.instanceId === props.activeInstanceId);
  const model = props?.model || picker?.getAttribute("aria-label") || picker?.textContent;
  return active?.driverKind === "antigravity" && /claude|gpt|opus|sonnet|haiku/i.test(model) ? "Claude / GPT" : "Gemini";
}

export function gravityLimits(doc) {
  const picker = doc.querySelector(T3_SELECTORS.modelPicker);
  const props = propsOf(picker, (p) => Array.isArray(p.instanceEntries) && p.activeInstanceId);
  const entries = props?.instanceEntries.filter(e => e.driverKind === "antigravity") ?? [];
  const entry = entries.find(e => e.instanceId === props.activeInstanceId) ?? (entries.length === 1 ? entries[0] : null);
  const limits = entry?.snapshot?.usageLimits ?? entry?.usageLimits;
  if (!Array.isArray(limits?.windows)) return null;
  const windows = limits.windows.filter(w => Number.isFinite(w.usedPercent) && ["weekly", "session"].includes(w.kind))
    .map(w => ({ kind: w.kind, usedPercent: w.usedPercent, resetsAt: w.resetsAt,
      label: w.id?.startsWith("3p-") ? "Claude / GPT" : w.id?.startsWith("gemini-") ? "Gemini" : w.label }));
  return windows.length ? { windows, label: entry.displayName || "Antigravity", checkedAt: limits.checkedAt } : null;
}
