import { T3_SELECTORS } from "./config.js";

// T3 0.1.18 exposes instance identity in component props, not the model's aria-label.
// Resolve the mounted branch because the DOM pointer can reference the previous render.
function propsOf(node, matches) {
  const key = Object.keys(node ?? {}).find((k) => k.startsWith("__reactFiber$"));
  if (!key) return null;
  let fiber = node[key];
  let root = fiber;
  while (root?.return) root = root.return;
  if (root?.stateNode?.current === root?.alternate && root?.alternate) fiber = fiber.alternate;
  for (let i = 0; fiber && i < 30; i++, fiber = fiber.return) {
    if (fiber.memoizedProps && matches(fiber.memoizedProps)) return fiber.memoizedProps;
  }
  return null;
}

export function limitInstance(button) {
  const id = propsOf(button, (p) => p.account?.namedBy?.instanceId)?.account.namedBy.instanceId;
  return typeof id === "string" && !id.includes("@") ? id : null;
}

export function activeProvider(doc) {
  const picker = doc.querySelector(T3_SELECTORS.modelPicker);
  const props = propsOf(picker, (p) => p.activeInstanceId && Array.isArray(p.instanceEntries));
  const entry = props?.instanceEntries.find((e) => e.instanceId === props.activeInstanceId);
  return entry ?? null;
}

export function activeCodex(doc) {
  const entry = activeProvider(doc);
  return entry?.driverKind === "codex" ? entry : null;
}

export function accountFeed(feed, entry) {
  const accounts = feed.codex.accounts;
  const matches = accounts.filter((a) => entry && (a.instanceId
    ? a.instanceId === entry.instanceId
    : a.label === entry.displayName?.trim().slice(0, 32)));
  const account = matches.length === 1 ? matches[0] : accounts.length === 1 && !accounts[0].instanceId ? accounts[0] : null;
  if (!account) return { ...feed, codex: null, codexSeries: [], unmatched: true };
  const history = feed.codexHistory?.find((h) => h.label === account.label && h.instanceId === account.instanceId);
  return {
    ...feed, selectedLabel: account.label, codexSeries: history?.points ?? [],
    codex: { ...feed.codex, accounts: [{ ...account, plan: "" }] },
  };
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
