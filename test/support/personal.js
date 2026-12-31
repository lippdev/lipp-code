// The setup the tests run against, in place of src/personal.js (see
// register.mjs). Reserved example.test hosts only.
export const T3_ORIGIN = "https://app.t3.codes";
export const HISTORY_LOOPBACK = "127.0.0.1";
export const FEED_BASE = "https://feeds.example.test/t3plus/";
export const TASKS_BASE = "https://tasks.example.test/";
export const ASSISTANT_GROUP = Object.freeze({
  botThreadId: "bot1",
  projectId: "p-ops",
  skipTitlePrefixes: Object.freeze(["Worker:"]),
});

/**
 * Names that make a routine group of their own across projects (docs/assistant-group.md,
 * "Routine groups"), until Settings > dither-code > Routine groups has a list.
 */
export const ROUTINE_GROUP_RULES = Object.freeze(["Reports"]);
