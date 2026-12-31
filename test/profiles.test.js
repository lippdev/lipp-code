import assert from "node:assert/strict";
import { test } from "node:test";
import { STORAGE_KEYS, T3PLUS } from "../src/config.js";
import { normalizeProfileView, threadToRestore } from "../src/profiles.js";
import { threadKeyFromPath } from "../src/threadKey.js";
import { normalizeT3PlusConfig } from "../src/remoteConfig.js";
import { computeProfileVisibility, findProfileBarSlot, findSidebarInner, scanSidebar } from "../src/sidebar.js";
import { createApp, createDom, createFakeChromeStorage, createFakeRemote, SAMPLE_CONFIG, settle, sidebarHtml } from "./helpers.js";

const profiles = normalizeT3PlusConfig(SAMPLE_CONFIG).config.profiles;
const work = profiles.find((p) => p.id === "work");
const personal = profiles.find((p) => p.id === "personal");
const flatWork = { ...work, threads: ["env1:a1"] };

function scanOf(html) {
  const dom = createDom("/", html);
  return { dom, scan: scanSidebar(findSidebarInner(dom.window.document)) };
}
const keysHidden = (scan, hidden) => scan.threads.filter((t) => hidden.has(t.li)).map((t) => t.key);
const visibleThreadKeys = (doc) =>
  [...doc.querySelectorAll("[data-thread-item]")].filter((li) => !li.hidden).map((li) => li.getAttribute("data-thread-item"));
const click = (dom, el) => el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));

test("threadKeyFromPath reads /<environmentId>/<threadId> and ignores app routes", () => {
  assert.equal(threadKeyFromPath("/env1/t1"), "env1:t1");
  assert.equal(threadKeyFromPath("/env%3Ax/t1/"), "env:x:t1");
  for (const path of ["/", "/settings/appearance", "/draft/abc", "/new", "/env1", "/a/b/c", "/pull-requests/x"]) {
    assert.equal(threadKeyFromPath(path), null, path);
  }
});

test("scanSidebar reads T3's row hooks: folders, threads, parents, titles, current row", () => {
  const { scan } = scanOf(sidebarHtml({ currentKey: "env1:w1" }));
  assert.deepEqual([...scan.folders.keys()], ["github.com/acme/api", "github.com/acme/web", "/home/me/notes"]);
  const a1 = scan.threads.find((t) => t.key === "env1:a1");
  assert.equal(a1.folderKey, "github.com/acme/api");
  assert.equal(a1.title, "Fix login");
  assert.equal(a1.titleEl.textContent, "Fix login");
  assert.equal(scan.threads.find((t) => t.current).key, "env1:w1");
});

test("scanSidebar recovers a title when T3's sr-only copy is missing", () => {
  const dom = createDom("/env1/x1", sidebarHtml());
  const inner = findSidebarInner(dom.window.document);
  inner.querySelector('[data-sidebar-row] .sr-only')?.remove();
  const scan = scanSidebar(inner);
  const first = scan.threads.find((thread) => thread.key === "env1:bot1");
  assert.equal(first.title, "[[t3plus:bot:v1]] Orchestrator");
  assert.equal(first.titleEl?.textContent, "[[t3plus:bot:v1]] Orchestrator");
});

test("project-grouped sidebar: a profile shows its folders and their threads", () => {
  const { scan } = scanOf(sidebarHtml());
  const { hidden } = computeProfileVisibility(scan, personal, {});
  assert.deepEqual(keysHidden(scan, hidden), ["env1:bot1", "env1:a1", "env1:w1"]);
  // The API folder stays because one of its threads (env1:a2) is an explicit member.
  assert.equal(hidden.has(scan.folders.get("github.com/acme/api").li), false);
  assert.equal(hidden.has(scan.folders.get("github.com/acme/web").li), true);
  assert.equal(hidden.has(scan.folders.get("/home/me/notes").li), false);

  const forWork = computeProfileVisibility(scan, work, {});
  assert.deepEqual(keysHidden(scan, forWork.hidden), ["env1:bot1", "env2:n1"]);
  assert.equal(computeProfileVisibility(scan, null, {}).hidden.size, 0, "All hides nothing");
});

test("flat sidebar: thread-level fallback, and a shelf with no visible rows is hidden", () => {
  const { scan } = scanOf(sidebarHtml({ folders: false }));
  assert.equal(scan.folders.size, 0);
  const { hidden } = computeProfileVisibility(scan, flatWork, {});
  assert.deepEqual(keysHidden(scan, hidden), ["env1:bot1", "env2:n1"]);
  assert.ok(hidden.has(scan.shelves.get("shelf:settled")));
});

test("the open thread stays visible (deep link) and is flagged as outside the profile", () => {
  const { scan } = scanOf(sidebarHtml({ currentKey: "env1:w1" }));
  const { hidden, outside } = computeProfileVisibility(scan, personal, { routeThreadKey: "env1:w1" });
  assert.equal(keysHidden(scan, hidden).includes("env1:w1"), false);
  assert.equal(outside, scan.threads.find((t) => t.key === "env1:w1").row);
  assert.equal(hidden.has(scan.folders.get("github.com/acme/web").li), false, "its folder stays too");
});

test("bots stay visible across profiles unless the profile opts out", () => {
  const { scan } = scanOf(sidebarHtml());
  const botKeys = new Set(["env1:bot1"]);
  assert.equal(keysHidden(scan, computeProfileVisibility(scan, personal, { botKeys }).hidden).includes("env1:bot1"), false);
  const quiet = { ...personal, showBots: false };
  assert.ok(keysHidden(scan, computeProfileVisibility(scan, quiet, { botKeys }).hidden).includes("env1:bot1"));
});

test("threadToRestore: stay when already a member, else the profile's last available thread", () => {
  const view = normalizeProfileView({ lastThreadByProfile: { work: "env1:w1", personal: "env2:gone" } });
  const base = { view, isAvailable: (k) => k !== "env2:gone" };
  assert.equal(threadToRestore({ ...base, profileId: "all", currentThreadKey: "env2:n1", isMember: () => false }), null);
  assert.equal(threadToRestore({ ...base, profileId: "work", currentThreadKey: "env1:a1", isMember: () => true }), null);
  assert.equal(threadToRestore({ ...base, profileId: "work", currentThreadKey: "env2:n1", isMember: () => false }), "env1:w1");
  assert.equal(threadToRestore({ ...base, profileId: "personal", currentThreadKey: "env1:a1", isMember: () => false }), null, "stale thread");
  assert.equal(threadToRestore({ ...base, profileId: "work", currentThreadKey: null, isMember: () => false }), "env1:w1");
});

test("T3's fading exit clones (inert, aria-hidden) are ignored by the scan", () => {
  const dom = createDom("/", sidebarHtml());
  const doc = dom.window.document;
  const folder = doc.querySelector('[data-testid="sidebar-project-folder"]');
  const clone = folder.cloneNode(true);
  clone.removeAttribute("data-testid");
  clone.setAttribute("aria-hidden", "true");
  clone.setAttribute("inert", "");
  folder.parentElement.append(clone);
  const scan = scanSidebar(findSidebarInner(doc));
  assert.equal(scan.folders.get("github.com/acme/api").li, folder);
});
