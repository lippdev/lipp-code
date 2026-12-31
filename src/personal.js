// Your setup. Every endpoint and integration dither-code uses is derived from this file
// (src/hosts.js). With the values below left empty, dither-code fetches nothing and the
// optional integrations stay off. See docs/setup.md.
//
// After you set an HTTPS base, add its origin to "host_permissions" in
// manifest.json (for example "https://files.example.com/*").
// test/manifest.test.js checks that every configured endpoint is covered.

/** The T3 web client the content script runs on. */
export const T3_ORIGIN = "https://app.t3.codes";

/**
 * Folder of the read-only JSON feeds written by server/publish_all.py
 * (t3plus.json, t3plus-bots.json, t3plus-home.json), ending in "/".
 * Example: "https://files.example.com/t3plus/". Empty: no feeds.
 */
export const FEED_BASE = "";

/** Base URL of a compatible task API (docs/setup.md), ending in "/". Empty: no Tasks or Calendar. */
export const TASKS_BASE = "";

/** Optional project for task and calendar details, e.g. Object.freeze({ projectId: "..." }). */
export const ASSISTANT_GROUP = null;
