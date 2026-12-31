import assert from "node:assert/strict";
import { test } from "node:test";
import { SYNCED_KEYS } from "../src/backup.js";
import { STORAGE_KEYS, T3PLUS } from "../src/config.js";
import {
  applyProjectAssignments,
  createProjectProfileMenu,
  createProjectProfileStore,
  normalizeProjectAssignments,
  projectProfileChoices,
} from "../src/projectProfiles.js";
import { normalizeT3PlusConfig } from "../src/remoteConfig.js";
import { profileIncludesProject } from "../src/sidebar.js";
import { createApp, createDom, createFakeChromeStorage, createFakeRemote, settle, sidebarHtml, threadRowHtml } from "./helpers.js";

// A common shape: one profile with every project but a few, one with only those few.
const CONFIG = {
  version: 1,
  profiles: [
    { id: "pat", label: "Pat", includeAll: true, excludeProjects: ["/home/me/notes"] },
    { id: "sam", label: "Sam", projects: ["/home/me/notes"] },
  ],
};
const config = normalizeT3PlusConfig(CONFIG).config;
const byId = (cfg, id) => cfg.profiles.find((p) => p.id === id);

test("applyProjectAssignments moves a project into one profile and out of the others", () => {
  const moved = applyProjectAssignments(config, { "github.com/acme/web": "sam", "/HOME/me/notes/": "pat", "x/y": "nobody" });
  assert.equal(profileIncludesProject(byId(moved, "sam"), "github.com/acme/web"), true);
  assert.equal(profileIncludesProject(byId(moved, "pat"), "github.com/acme/web"), false, "includeAll profile excludes it");
  assert.equal(profileIncludesProject(byId(moved, "pat"), "/home/me/notes"), true, "matched however the path is written");
  assert.equal(profileIncludesProject(byId(moved, "sam"), "/home/me/notes"), false);
  assert.deepEqual(byId(moved, "sam").projects, ["github.com/acme/web"]);
  assert.equal(profileIncludesProject(byId(moved, "pat"), "x/y"), true, "an unknown profile id changes nothing");
  assert.equal(byId(config, "sam").projects.length, 1, "the loaded config is not changed");
  assert.equal(applyProjectAssignments(config, {}), config);
  assert.deepEqual(
    projectProfileChoices(moved, "github.com/acme/web").map((c) => [c.id, c.checked]),
    [["pat", false], ["sam", true]],
  );
});

test("assignments are validated, stored and mirrored to Chrome Sync", async () => {
  assert.deepEqual(normalizeProjectAssignments({ a: "pat", b: "Not An Id", "": "pat", c: 3 }), { a: "pat" });
  assert.ok(SYNCED_KEYS.includes(STORAGE_KEYS.projectProfiles));
  const storage = createFakeChromeStorage();
  const store = createProjectProfileStore(storage.area, storage.onChanged);
  assert.deepEqual(await store.assign("p1", "sam"), { p1: "sam" });
  assert.deepEqual(await store.assign("p1", null), {});
});

/** T3's web context menu as diffRendering's g0t builds it: a menu, a list, buttons. */
function t3Menu(doc, labels) {
  const menu = doc.createElement("div");
  menu.dataset.contextMenu = "true";
  menu.dataset.level = "0";
  menu.setAttribute("role", "menu");
  const list = doc.createElement("div");
  for (const label of labels) {
    const item = doc.createElement("button");
    item.setAttribute("role", "menuitem");
    item.textContent = label;
    list.append(item);
  }
  menu.append(list);
  return menu;
}

test("a project folder's right-click menu gets a Profile group; choosing one saves it and closes the menu", async () => {
  const dom = createDom("/", sidebarHtml());
  const doc = dom.window.document;
  const chosen = [];
  const escapes = [];
  doc.addEventListener("keydown", (e) => e.key === "Escape" && escapes.push(doc.activeElement), true);
  const menu = createProjectProfileMenu({
    doc,
    win: dom.window,
    choices: (key) => projectProfileChoices(config, key),
    onChoose: (key, id) => chosen.push([key, id]),
  });

  // Without threadProject, a thread row's menu is left alone.
  doc.querySelector('[data-sidebar-row="env1:a1"]').dispatchEvent(new dom.window.MouseEvent("contextmenu", { bubbles: true }));
  const threadMenu = t3Menu(doc, ["Pin thread"]);
  doc.body.append(threadMenu);
  await settle();
  assert.equal(threadMenu.querySelector(`[${T3PLUS.ownedAttr}]`), null);
  threadMenu.remove();

  doc.querySelector('[data-sidebar-row="folder:/home/me/notes"]').dispatchEvent(new dom.window.MouseEvent("contextmenu", { bubbles: true }));
  const folderMenu = t3Menu(doc, ["New thread", "Copy path", "Project settings"]);
  doc.body.append(folderMenu);
  await settle();
  const items = [...folderMenu.querySelectorAll('[role="menuitemradio"]')];
  assert.deepEqual(items.map((b) => [b.textContent, b.getAttribute("aria-checked")]), [["Pat", "false"], ["Sam", "true"]]);
  assert.ok(folderMenu.querySelector('[role="separator"]'));
  assert.equal(folderMenu.querySelectorAll("button").length, 5, "T3's keyboard navigation walks every button");

  items[0].click();
  assert.deepEqual(chosen, [["/home/me/notes", "pat"]]);
  assert.equal(escapes.length, 1, "T3's menu is closed the way T3 closes it");
  assert.equal(escapes[0], items[0], "with focus inside the menu, so T3 handles the Escape");

  // Choosing the profile it is already in saves nothing.
  items[1].click();
  assert.equal(chosen.length, 1);
  menu.stop();
});
