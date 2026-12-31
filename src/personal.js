// Your setup. Every endpoint and integration dither-code uses is derived from this file
// (src/hosts.js). With the values below left empty, dither-code fetches nothing and the
// optional integrations stay off. See docs/setup.md.
//
// After you set an HTTPS base, add its origin to "host_permissions" in
// manifest.json (for example "https://files.example.com/*").
// test/manifest.test.js checks that every configured endpoint is covered.

/** The T3 web client the content script runs on. */
export const T3_ORIGIN = "https://app.t3.codes";
/** Optional desktop-only companion. Never route history requests to a remote host. */
export const HISTORY_LOOPBACK = "127.0.0.1";

/**
 * Folder of the read-only JSON feeds written by server/publish_all.py
 * (t3plus.json, t3plus-bots.json, t3plus-home.json), ending in "/".
 * Example: "https://files.example.com/t3plus/". Empty: no feeds.
 */
export const FEED_BASE = "";

/** Base URL of a compatible task API (docs/setup.md), ending in "/". Empty: no Tasks or Calendar. */
export const TASKS_BASE = "";

/**
 * Optional Assistant group (docs/assistant-group.md): the Assistant's row heads
 * a group at the top of the sidebar and opens this project's new-thread draft,
 * whose headline greets ownerName. The active top-level threads of the project
 * sit under it, except workers whose title starts with one of skipTitlePrefixes.
 * botThreadId is the Assistant's id for its face and profile membership (a
 * thread id of your choice; settings saved for it follow it). label names the
 * row (default "Assistant"). server/feedconfig.py ASSISTANT_PROJECT repeats
 * projectId. Example:
 *   Object.freeze({ botThreadId: "<thread id>", projectId: "<project id>", label: "Assistant", ownerName: "", skipTitlePrefixes: Object.freeze([]) })
 */
export const ASSISTANT_GROUP = null;

/**
 * Names that make a routine group of their own across projects (docs/assistant-group.md,
 * "Routine groups"), until Settings > dither-code > Routine groups has a list. Example: ["Reports"].
 */
export const ROUTINE_GROUP_RULES = Object.freeze([]);
