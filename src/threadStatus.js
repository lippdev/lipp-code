// T3's row aria-label is "<title>, <status label>, <project>" (Sidebar.logic.ts
// resolveSidebarRowAccessibility); status labels from SidebarThreadRow.tsx.
const STATUS_BY_LABEL = new Map([
  ["Setting up", "working"],
  ["Goal", "working"],
  ["Working", "working"],
  ["Waiting", "waiting"],
  ["Approval", "attention"],
  ["Input", "attention"],
  ["Request", "attention"],
  ["Limited", "failed"],
  ["Failed", "failed"],
  ["Woke", "attention"], // a snoozed thread woke up: it wants you (T3 shows it in warning color)
  ["Done", "done"],
]);

/** T3's status label from a row's aria-label, or null when it does not start with the title. */
function rowStatusLabel(ariaLabel, title) {
  const prefix = `${title}, `;
  if (typeof ariaLabel !== "string" || !ariaLabel.startsWith(prefix)) return null;
  return ariaLabel.slice(prefix.length).split(", ")[0];
}

/** working | waiting | attention | failed | done | idle, from the row's aria-label. */
export function parseRowStatus(ariaLabel, title) {
  return STATUS_BY_LABEL.get(rowStatusLabel(ariaLabel, title)) ?? "idle";
}

/** T3's row distinguishes approvals from questions; older feeds only know attention. */
export function requestKind(thread) {
  const label = rowStatusLabel(thread?.ariaLabel, thread?.title);
  return label === "Approval" ? "approval" : label === "Input" ? "question" : null;
}
