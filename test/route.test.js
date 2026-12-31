import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { routerNavigate } from "../src/assistantHome.js";
import { readDraftIdentity } from "../src/draftDetails.js";
import { isDesktopApp, routeAnchor, routePath, routeUrl } from "../src/route.js";
import { threadKeyFromPath } from "../src/threadKey.js";
import { T3_APPEARANCE_HTML, createApp, createDom, settle, sidebarHtml } from "./helpers.js";

/** Only what route.js reads. */
const at = (url) => { const { protocol, pathname, hash } = new URL(url); return { location: { protocol, pathname, hash } }; };
const web = (path) => at(`https://app.t3.codes${path}`);
const desktop = (hash) => at(`t3code://app/${hash}`);

test("web routes are the plain path and hash, untouched", () => {
  for (const path of ["/", "/usage", "/env1/a1", "/draft/new1", "/settings/appearance"]) {
    assert.equal(routePath(web(path)), path);
    assert.equal(routePath(web(`${path}?tab=x#/usage`)), path, "a hash that looks like a route is not one on the web");
    assert.equal(routeUrl(web("/"), path), path);
  }
  assert.equal(routeAnchor(web("/settings/appearance#t3plus")), "#t3plus");
  assert.equal(routeAnchor(web("/settings/appearance")), "");
  assert.equal(isDesktopApp(web("/")), false);
  assert.equal(isDesktopApp(undefined), false);
});

test("the desktop app's routes are read from the hash", () => {
  for (const path of ["/", "/usage", "/env1/a1", "/draft/new1", "/settings/appearance"]) {
    assert.equal(routePath(desktop(`#${path}`)), path);
    assert.equal(routePath(desktop(`#${path}?tab=limits`)), path);
    assert.equal(routeAnchor(desktop(`#${path}`)), "");
    assert.equal(routeUrl(desktop(""), path), `#${path}`);
  }
  assert.equal(routePath(desktop("")), "/", "before T3's router has written a route");
  assert.equal(routePath(desktop("#/settings/appearance#t3plus")), "/settings/appearance");
  assert.equal(routeAnchor(desktop("#/settings/appearance?x=1#t3plus")), "#t3plus");
  assert.equal(isDesktopApp(at("t3code-dev://app/#/usage")), true);
  assert.equal(threadKeyFromPath(routePath(desktop("#/env1/mcp%3Aa1"))), "env1:mcp:a1");
  assert.equal(threadKeyFromPath(routePath(desktop("#/settings/appearance"))), null);
});

test("routerNavigate pushes the route each router reads, once", () => {
  for (const [win, expected] of [[web("/env1/a1"), "/draft/x"], [desktop("#/env1/a1"), "#/draft/x"]]) {
    const pushed = [];
    const events = [];
    Object.assign(win, {
      history: { state: { __TSR_index: 3 }, pushState: (state, _title, url) => pushed.push([state.__TSR_index, url]) },
      PopStateEvent: class { constructor(type, init) { Object.assign(this, { type }, init); } },
      dispatchEvent: (event) => events.push(event.type),
    });
    routerNavigate(win, "/env1/a1");
    assert.deepEqual(pushed, [], "already there");
    routerNavigate(win, "/draft/x");
    assert.deepEqual(pushed, [[4, expected]]);
    assert.deepEqual(events, ["popstate"]);
  }
});

test("a draft is recognized on a hash route", () => {
  const doc = new JSDOM('<button data-slot="x"></button>').window.document;
  doc.querySelector = () => doc.body; // the draft's project picker is on the page
  const draft = { environmentId: "env1", projectId: "p1", threadId: "t1" };
  const localStorage = { getItem: () => JSON.stringify({ state: { draftThreadsByThreadKey: { "new 1": draft } } }) };
  assert.deepEqual(readDraftIdentity({ ...desktop("#/draft/new%201"), localStorage }, doc), { ...draft, draftKey: "new 1" });
  assert.equal(readDraftIdentity({ ...desktop("#/env1/a1"), localStorage }, doc), null);
});

const limits = `
  <div><button aria-label="Refresh limits"></button></div>
  <div role="presentation"><div data-slot="scroll-area-viewport"><div>
    <section id="Claude"><div><h2>Claude</h2></div><div><div><span>Weekly</span></div><div class="@container/pool"></div></div></section>
  </div></div></div>`;

/** The same page in the browser and in the desktop app. */
const surfaces = [
  ["web", (route, html) => createDom(route, html)],
  ["desktop", (route, html) => {
    const dom = createDom("/", html);
    dom.reconfigure({ url: `t3code://app/#${route}` });
    return dom;
  }],
];

for (const [name, open] of surfaces) {
  test(`${name}: the Usage page is themed on its own route only, without a feed, and its switch works`, async () => {
    const dom = open("/usage", `<main>${limits}</main>`);
    const doc = dom.window.document;
    const { app } = createApp(dom, undefined, { homeFeed: null });
    const themed = () => doc.querySelectorAll("[data-t3plus-limits-section]").length;
    const check = async () => { app.watcher.flush(); await settle(); };
    try {
      await app.start();
      await check();
      assert.equal(themed(), 1);
      await app.actions.setUsagePage("limits", false);
      await check();
      assert.equal(themed(), 0);
      await app.actions.setUsagePage("limits", true);
      await check();
      assert.equal(themed(), 1);
      dom.reconfigure({ url: name === "web" ? "https://app.t3.codes/env1/a1" : "t3code://app/#/env1/a1" });
      await check();
      assert.equal(themed(), 0, "another route");
    } finally { app.stop(); dom.window.close(); }
  });

  test(name + ": settings mount while the native sidebar stays intact", async () => {
    const dom = open("/settings/appearance", `${T3_APPEARANCE_HTML}${sidebarHtml()}`);
    const doc = dom.window.document;
    const { app } = createApp(dom);
    try {
      await app.start();
      app.watcher.flush();
      const text = doc.body.textContent;
      assert.ok(text.includes("Usage graphs"));
      assert.equal(text.includes("Compact sidebar header"), false);
      assert.equal(doc.querySelector(".t3plus-badge").textContent, name === "web" ? "Extension" : "Desktop");
      assert.equal(doc.documentElement.hasAttribute("data-t3plus-compact-sidebar"), false);
      assert.equal(doc.documentElement.hasAttribute("data-t3plus-title-first"), false);
      assert.equal(doc.querySelectorAll("[data-t3plus-bot]").length, 0);
    } finally { app.stop(); dom.window.close(); }
  });
}
