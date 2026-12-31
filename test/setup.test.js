// `node install.mjs` for browsers and the choice between them and the desktop app. Every
// path is in a temporary folder; no real browser, clipboard or setting is touched.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { browserData, extensionFolder, extensionId, findBrowsers, lastRan, openBrowser, readDefault, writeExtension } from "../tools/desktop/browsers.mjs";
import { pack, unpack } from "../tools/desktop/bundle.mjs";
import { setup } from "../tools/desktop/setup.mjs";
import { Cancelled, LOGO, barFrame, createUi, fit, logoFrame } from "../tools/desktop/ui.mjs";
import { fakePayload } from "./support/fakeT3App.js";

const manifestFile = new URL("../manifest.json", import.meta.url);
const { key } = JSON.parse(await readFile(manifestFile, "utf8"));
const ID = "nclfnobogafdmfohgibkgeefijieoeoc";
const files = (version, extra = {}) => new Map(Object.entries({ "manifest.json": JSON.stringify({ version, key }), "content.js": `// ${version}`, "assets/a.svg": "<svg/>", ...extra }).map(([name, text]) => [name, Buffer.from(text)]));
const touch = async (path) => { await mkdir(join(path, ".."), { recursive: true }); await writeFile(path, ""); };

/** A computer with browsers and a person who picks from menus. */
async function computer(platform, work) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "t3plus-setup-")));
  const home = join(root, "home");
  const env = { LOCALAPPDATA: join(root, "local"), ProgramFiles: join(root, "programs") };
  const data = browserData({ platform, home, env });
  const profiles = join(root, "profiles");
  const chrome = { name: "Chrome", page: "chrome://extensions", open: ["chrome"], profiles, isDefault: true };
  const pc = {
    root, home, env, data, folder: extensionFolder(data), chrome, browsers: [chrome], picks: [], menus: [], opened: [], copied: [], desktop: [], log: [],
    terminal: true, extension: files("1.0.0"), desktopCode: 0, during: true, onWait: async () => "seen",
    said: () => pc.log.join("\n"),
    run: (...args) => {
      Object.assign(pc, { menus: [], opened: [], copied: [], desktop: [], log: [] });
      const same = (text) => text;
      const ui = {
        paint: { blue: same, dim: same, bold: same, green: same }, log: (line = "") => pc.log.push(line), during: async (label, step) => { const result = await step; pc.log.push(label); return result; },
        choose: async (title, options) => {
          pc.menus.push({ title, labels: options.map(({ label }) => label), notes: options.map(({ note }) => note) });
          const pick = pc.picks.shift();
          if (!pick) throw new Cancelled("Nothing was changed.");
          return options.find(({ label }) => label === pick).value;
        },
        waitFor: async (lines, { until, actions }) => { pc.log.push(...lines("…")); return pc.onWait({ until, actions, lines }); },
      };
      return setup(args, {
        desktop: fakePayload("1.0.0"), browser: pc.extension, platform, home, env, nodeVersion: "22.1.0", isRoot: false, terminal: pc.terminal, ui, places: [join(root, "apps")],
        find: async () => pc.browsers, open: async (browser, url) => { pc.opened.push(url ? `${browser.name} ${url}` : browser.name); return true; },
        copy: async (text) => { pc.copied.push(text); return true; },
        desktopSetup: async (words) => { pc.desktop.push(words); return pc.desktopCode; },
      });
    },
  };
  try { await work(pc); } finally { await rm(root, { recursive: true, force: true, maxRetries: 5 }); }
}

for (const platform of ["darwin", "win32", "linux"]) {
  const on = (name, work) => test(`${platform}: ${name}`, () => computer(platform, work));
  const hasDesktop = platform !== "linux";

  on("browser: puts the files in place, copies the address then the folder, notices Lipp Code and opens T3", async (pc) => {
    pc.picks = ["Chrome"];
    pc.onWait = async ({ until, actions }) => {
      assert.equal(await until(), false, "not there yet");
      await actions.return();
      const store = join(pc.chrome.profiles, "Profile 2", "Local Extension Settings", ID);
      await mkdir(store, { recursive: true });
      await utimes(store, new Date(), new Date(Date.now() + 5000));
      assert.equal(await until(), true);
      return "seen";
    };
    assert.equal(await pc.run("browser"), 0, pc.said());
    assert.deepEqual(pc.menus[0].labels, ["Chrome", "Not now"]);
    assert.deepEqual(pc.copied, ["chrome://extensions", pc.folder]);
    assert.deepEqual(pc.opened, ["Chrome", "Chrome https://app.t3.codes"]);
    assert.equal(JSON.parse(await readFile(join(pc.folder, "manifest.json"), "utf8")).version, "1.0.0");
    for (const part of ["Developer mode", "Load unpacked", pc.folder, "app.t3.codes, and no other site", "running in Chrome"]) assert.ok(pc.said().includes(part), part);
  });

  on("a later run updates what is there with no question, and drops files the new version lost", async (pc) => {
    pc.picks = ["Not now"];
    pc.extension = files("1.0.0", { "old/gone.js": "x" });
    assert.equal(await pc.run("browser"), 0);
    assert.deepEqual(pc.opened, [], "not now opens nothing");
    pc.extension = files("1.1.0");
    assert.equal(await pc.run("check"), 2);
    assert.match(pc.said(), /1\.0\.0, and 1\.1\.0 is out/);
    for (const terminal of [true, false]) {
      pc.terminal = terminal;
      assert.equal(await pc.run(), 0, pc.said());
      assert.deepEqual([pc.menus, pc.opened, pc.copied, pc.desktop], [[], [], [], []]);
    }
    assert.equal(await readFile(join(pc.folder, "content.js"), "utf8"), "// 1.1.0");
    assert.deepEqual((await readdir(pc.folder)).filter((name) => name !== "old").sort(), ["assets", "content.js", "manifest.json"]);
    assert.deepEqual(await readdir(join(pc.folder, "old")).catch(() => []), []);
  });

  on("remove deletes only its own files", async (pc) => {
    pc.picks = ["Not now"];
    await pc.run("browser");
    await writeFile(join(pc.folder, "mine.txt"), "keep");
    assert.equal(await pc.run("remove"), 0);
    assert.deepEqual(await readdir(pc.folder), ["mine.txt"]);
    assert.match(pc.said(), /click Remove/);
    assert.deepEqual(pc.desktop, hasDesktop ? [["remove"]] : []);
    assert.equal(await pc.run("browser"), 1, "a folder it did not make is left alone");
    assert.match(pc.said(), /left alone/);
    assert.deepEqual(await readdir(pc.folder), ["mine.txt"]);
  });

  on("nothing installed: asks where, and leaving the menu changes nothing", async (pc) => {
    assert.equal(await pc.run(), 130);
    if (!hasDesktop) { assert.match(pc.menus[0].title, /which browser/); return; }
    assert.deepEqual(pc.menus[0].labels, ["Desktop app", "Browser", "Both"]);
    assert.deepEqual(pc.menus[0].notes.slice(0, 2), ["not found on this computer", "Chrome, your default"]);
    assert.deepEqual([pc.desktop, await readdir(pc.data).catch(() => [])], [[], []]);
    pc.picks = ["Desktop app"];
    assert.equal(await pc.run(), 0);
    assert.deepEqual(pc.desktop, [[]]);
    pc.picks = ["Both", "Not now"];
    pc.desktopCode = 1;
    assert.equal(await pc.run(), 1, "a refused desktop step still shows");
    assert.deepEqual(pc.desktop, [[]]);
  });

  on("words, no terminal, and no Chromium browser", async (pc) => {
    for (const words of [["brwser"], ["browser", "now"], ["check", "x"]]) { assert.equal(await pc.run(...words), 1); assert.deepEqual(pc.desktop, []); }
    if (hasDesktop) {
      await pc.run("desktop", "check");
      assert.deepEqual(pc.desktop, [["check"]]);
      await pc.run("app", "/x/T3 Code.app");
      assert.deepEqual(pc.desktop, [["app", "/x/T3 Code.app"]]);
      pc.terminal = false;
      await pc.run();
      assert.deepEqual([pc.desktop, pc.menus], [[], []], "no desktop app here: the browser, without a question");
      assert.match(pc.said(), /Load unpacked/);
      await pc.run("remove");
      const { browsers } = pc;
      pc.browsers = [];
      await pc.run();
      assert.deepEqual([pc.desktop, pc.menus], [[[]], []], "nothing found: the desktop installer says so");
      pc.browsers = browsers;
    } else assert.equal(await pc.run("desktop"), 1);
    pc.terminal = false;
    assert.equal(await pc.run("browser"), 0);
    assert.deepEqual([pc.opened, pc.copied, pc.menus], [[], [], []]);
    assert.match(pc.said(), /Load unpacked/);
    pc.browsers = [];
    assert.equal(await pc.run("browser"), 1);
    assert.match(pc.said(), /needs Chrome, Edge, Brave/);
  });
}

for (const platform of ["darwin", "win32", "linux"]) test(`${platform}: help, version and check answer without changing anything`, () => computer(platform, async (pc) => {
  for (const word of ["help", "--help", "-h"]) {
    assert.equal(await pc.run(word), 0);
    assert.match(pc.said(), /node install.mjs remove/);
  }
  for (const word of ["version", "--version", "-v"]) { assert.equal(await pc.run(word), 0); assert.equal(pc.said(), "1.0.0"); }
  assert.equal(await pc.run("check"), 2);
  assert.match(pc.said(), /not in a browser here/);
  assert.deepEqual([pc.menus, pc.opened, pc.copied, pc.desktop], [[], [], [], []]);
  assert.equal(await stat(pc.data).catch(() => null), null, "nothing was written");
  await pc.run("browser", "x");
  pc.terminal = false;
  await pc.run("browser");
  pc.extension = files("1.1.0");
  await pc.run("version");
  assert.equal(pc.said(), "1.1.0 (yours, in the browser: 1.0.0)");
}));

test("a program the system will not start is a plain no, not a crash", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "t3plus-blocked-")));
  try {
    const file = join(root, "blocked.exe");
    await writeFile(file, "");
    assert.equal(await openBrowser({ open: [file] }), false);
    assert.equal(await openBrowser({ open: [join(root, "missing.exe")] }), false);
    assert.equal(await openBrowser({ open: null }), false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a long folder never hides that it was copied, and a missing clipboard says so once", async () => {
  await computer("darwin", async (pc) => {
    pc.picks = ["Chrome"];
    let shown = "";
    pc.onWait = async ({ actions, lines }) => { await actions.return(); shown = lines("…").at(-1); return "left"; };
    assert.equal(await pc.run("browser"), 0);
    assert.match(shown, /Enter copies the folder ✓ · a/);
    assert.ok(shown.length < 80);
  });
});

test("a Snap browser gets its own profile folder and a word about hidden folders", async () => {
  await computer("linux", async (pc) => {
    pc.browsers = [{ name: "Chromium", page: "chrome://extensions", open: ["/snap/bin/chromium"], profiles: join(pc.root, "none"), snap: true, isDefault: true }];
    pc.terminal = false;
    assert.equal(await pc.run("browser"), 0);
    assert.match(pc.said(), /Snap, which cannot open hidden folders[\s\S]*cp -r/);
  });
});

test("an unlisted Windows browser called chrome.exe goes by its folder's name", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "t3plus-other-")));
  try {
    const exe = join(root, "Acme", "Swift", "Application", "chrome.exe");
    await touch(exe);
    await touch(join(root, "Acme", "Swift", "Application", "140.0.1", "chrome_100_percent.pak"));
    const read = async (_, [, key]) => (key.includes("UserChoice") ? "    ProgId    REG_SZ    SwiftHTM" : `    (Default)    REG_SZ    "${exe}" --single-argument %1`);
    const [found] = await findBrowsers({ platform: "win32", home: root, env: {}, read });
    assert.equal(found?.name, "Swift");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("finds browsers and the default one on each system", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "t3plus-browsers-")));
  try {
    const env = { LOCALAPPDATA: join(root, "local"), ProgramFiles: join(root, "programs"), PATH: join(root, "bin"), XDG_CONFIG_HOME: join(root, "config") };
    const helium = join(env.LOCALAPPDATA, "imput/Helium/Application/chrome.exe");
    await touch(helium);
    await touch(join(env.ProgramFiles, "Google/Chrome/Application/chrome.exe"));
    const registry = async (_command, args) => (args[1].includes("UserChoice") ? "    ProgId    REG_SZ    HeliumHTM.ABC1\r\n" : args[1] === "HKCR\\HeliumHTM.ABC1\\shell\\open\\command" ? `    (Default)    REG_SZ    "${helium}" --single-argument %1\r\n` : "");
    const windows = await findBrowsers({ platform: "win32", home: root, env, read: registry });
    assert.deepEqual(windows.map(({ name, isDefault }) => [name, isDefault]), [["Helium", true], ["Chrome", false]], "same file name, told apart by folder");
    assert.equal(windows[0].profiles, join(env.LOCALAPPDATA, "imput/Helium/User Data"));

    const apps = join(root, "Applications");
    await mkdir(join(apps, "Google Chrome.app"), { recursive: true });
    await mkdir(join(apps, "Arc.app"), { recursive: true });
    const handlers = `(\n        {\n        LSHandlerPreferredVersions =         {\n            LSHandlerRoleAll = "-";\n        };\n        LSHandlerRoleAll = "company.thebrowser.browser";\n        LSHandlerURLScheme = https;\n    },\n        {\n        LSHandlerRoleAll = "com.apple.mail";\n        LSHandlerURLScheme = mailto;\n    }\n)`;
    const mac = await findBrowsers({ platform: "darwin", home: root, env, read: async () => handlers, macPlaces: [apps] });
    assert.deepEqual(mac.map(({ name, isDefault, page }) => [name, isDefault, page]), [["Arc", true, "arc://extensions"], ["Chrome", false, "chrome://extensions"]]);

    // Ardia by path and by bundle id; Arc as a Store app, which only the person can open.
    const ardia = join(env.LOCALAPPDATA, "Programs/Ardia/Ardia.exe");
    await touch(ardia);
    await mkdir(join(env.LOCALAPPDATA, "Packages", "TheBrowserCompany.Arc_ttt1ap7aakyb4"), { recursive: true });
    const asDefault = (exe) => async (_command, args) => (args[1].includes("UserChoice") ? "    ProgId    REG_SZ    SomeHTM\r\n" : `    (Default)    REG_SZ    "${exe}" --single-argument %1\r\n`);
    const more = await findBrowsers({ platform: "win32", home: root, env, read: asDefault(ardia) });
    assert.deepEqual(more.map(({ name, page }) => [name, page]), [["Ardia", "ardia://extensions"], ["Chrome", "chrome://extensions"], ["Helium", "chrome://extensions"], ["Arc", "arc://extensions"]]);
    assert.equal(more[0].profiles, join(env.LOCALAPPDATA, "Ardia/User Data"));
    assert.deepEqual([more[3].open, more[3].profiles], [null, join(env.LOCALAPPDATA, "Packages/TheBrowserCompany.Arc_ttt1ap7aakyb4/LocalCache/Local/Arc/User Data")]);
    await mkdir(join(apps, "Ardia.app"));
    const macArdia = await findBrowsers({ platform: "darwin", home: root, env, read: async () => handlers.replace("company.thebrowser.browser", "com.ardia.browser"), macPlaces: [apps] });
    assert.deepEqual([macArdia[0].name, macArdia[0].profiles], ["Ardia", join(root, "Library", "Application Support", "com.ardia.browser/Chromium")]);

    // A default browser nobody listed: offered when its files are Chromium's, and left out when they are not.
    const novel = join(root, "Novel", "Novel.exe");
    await touch(novel);
    assert.ok(!(await findBrowsers({ platform: "win32", home: root, env, read: asDefault(novel) })).some(({ name }) => name === "Novel"));
    await touch(join(root, "Novel", "160.0.1.2", "chrome_100_percent.pak"));
    const [first] = await findBrowsers({ platform: "win32", home: root, env, read: asDefault(novel) });
    assert.deepEqual([first.name, first.open, first.profiles, first.isDefault], ["Novel", [novel], null, true]);
    const app = join(root, "Novel.app");
    const novelRead = async (command) => (command.endsWith("mdfind") ? `${app}\n` : handlers.replace("company.thebrowser.browser", "dev.novel"));
    await mkdir(app);
    assert.ok(!(await findBrowsers({ platform: "darwin", home: root, env, read: novelRead, macPlaces: [apps] })).some(({ name }) => name === "Novel"));
    await touch(join(app, "Contents/Frameworks/Novel Framework.framework/Resources/chrome_100_percent.pak"));
    assert.equal((await findBrowsers({ platform: "darwin", home: root, env, read: novelRead, macPlaces: [apps] }))[0].name, "Novel");

    await touch(join(root, "bin", "chromium"));
    const linux = await findBrowsers({ platform: "linux", home: root, env, read: async () => "chromium.desktop\n" });
    assert.deepEqual(linux.map(({ name, isDefault }) => [name, isDefault]), [["Chromium", true]]);
    for (const platform of ["win32", "darwin", "linux"]) assert.equal(Object.values(await readDefault({ platform, read: async () => "" })).filter(Boolean).length, 0, "a system that says nothing");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("the extension id is the one the browser will use, and only its own storage folder's dates are read", async () => {
  assert.equal(extensionId(key), ID);
  assert.equal(await lastRan({ profiles: join(tmpdir(), "t3plus-none") }, ID), 0);
  assert.equal(await lastRan({ profiles: null }, ID), 0);
});

test("a file name cannot leave the extension folder", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "t3plus-names-")));
  try {
    await assert.rejects(writeExtension(join(root, "data"), files("1.0.0", { "../../out.js": "x" })), /Unexpected file name/);
    assert.deepEqual(await readdir(root), ["data"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("packing keeps every byte of both sets", () => {
  const sets = { desktop: files("1.0.0", { "é.txt": "ünï" }), browser: files("2.0.0", { empty: "" }) };
  const back = unpack(pack(sets));
  assert.deepEqual(Object.keys(back), ["desktop", "browser"]);
  for (const set of ["desktop", "browser"]) assert.deepEqual([...back[set]].map(([name, bytes]) => [name, bytes.toString()]), [...sets[set]].map(([name, bytes]) => [name, bytes.toString()]));
});

const plain = (line) => line.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "");
test("the logo and bar keep their size at every moment and color depth", () => {
  for (const depth of [8, 24]) for (const ms of [0, 100, 450, 9999]) {
    const frame = logoFrame(ms, depth);
    assert.equal(frame.length, LOGO.rows);
    for (const line of frame) assert.equal(plain(line).length, LOGO.columns + 2);
  }
  assert.notDeepEqual(logoFrame(500), logoFrame(900), "it moves");
  assert.equal(barFrame(1234).length, 10);
  assert.equal(plain(fit("\u001b[1mabcdef\u001b[0m", 3)), "ab…");
  assert.equal(plain(fit("\u001b[1mabc\u001b[0m", 3)), "abc");
  assert.equal(plain(fit("  \u001b[1mabc\u001b[0m   \u001b[2mnot found here\u001b[0m", 12)), "  abc   not…");
});

/** A terminal that keeps what is written and can type. */
function terminal({ columns = 100, rows = 40, depth = 24, env = {} } = {}) {
  const input = Object.assign(new PassThrough(), { isTTY: true, raw: [], setRawMode(on) { this.raw.push(on); } });
  const output = { isTTY: true, columns, rows, text: "", getColorDepth: () => depth, write(text) { this.text += text; } };
  return { input, output, ui: createUi({ input, output, env }) };
}

test("the menu takes keys at once, and gives the terminal back", async () => {
  const options = ["Desktop app", "Browser", "Both"].map((label) => ({ value: label, label }));
  for (const [typed, expected] of [["\r", "Desktop app"], ["\u001b[B\r", "Browser"], ["\u001b[A\r", "Both"], ["2", "Browser"]]) {
    const { input, output, ui } = terminal();
    const began = performance.now();
    const answer = ui.choose("Where?", options);
    input.write(typed);
    assert.equal(await answer, expected);
    assert.ok(performance.now() - began < 400, "never waits for the logo");
    assert.deepEqual(input.raw, [true, false]);
    assert.ok(output.text.includes("▀") && output.text.lastIndexOf("\u001b[?25h") > output.text.lastIndexOf("\u001b[?25l"), "logo shown, cursor back");
  }
  const { input, ui } = terminal();
  const answer = ui.choose("Where?", options);
  input.write("\u0003");
  await assert.rejects(answer, Cancelled);
  assert.deepEqual(input.raw, [true, false]);
});

test("no logo or color where a terminal cannot show it", async () => {
  for (const settings of [{ depth: 1 }, { env: { NO_COLOR: "1" } }, { env: { TERM: "dumb" } }, { columns: 40 }, { rows: 12 }]) {
    const { input, output, ui } = terminal(settings);
    const answer = ui.choose("Where?", [{ value: 1, label: "One" }]);
    input.write("\r");
    await answer;
    assert.ok(!output.text.includes("▀"), JSON.stringify(settings));
    if (!settings.columns && !settings.rows) assert.doesNotMatch(output.text, /\u001b\[(?:1|2|3\d[;\d]*)m/);
  }
});

test("the guide ends when Lipp Code is seen, on its keys, and only once", async () => {
  const lines = (bar) => [`${bar} waiting`];
  for (const [typed, seen, expected] of [["", true, "seen"], ["q", false, "left"], ["d", false, "seen"], ["\u0003", false, "left"]]) {
    const { input, output, ui } = terminal();
    const how = ui.waitFor(lines, { until: async () => seen, every: 10, actions: { d: () => "seen", a: () => {} } });
    if (typed) input.write(`a${typed}${typed}`);
    assert.equal(await how, expected);
    assert.deepEqual(input.raw, [true, false]);
    const after = output.text.length;
    await new Promise((done) => setTimeout(done, 80));
    assert.equal(output.text.length, after, "nothing is drawn after it");
  }
});

test("quick work prints one line; slow work shows the bar first; failures pass through", async () => {
  const quick = terminal();
  assert.equal(await quick.ui.during("Quick", Promise.resolve(7)), 7);
  assert.equal(plain(quick.output.text), "  ✓ Quick\n");
  const slow = terminal();
  await slow.ui.during("Slow", new Promise((done) => setTimeout(done, 250)));
  assert.match(slow.output.text, /[░▒▓█]/);
  assert.ok(plain(slow.output.text).trimEnd().endsWith("✓ Slow"));
  const busy = terminal();
  await busy.ui.during("Busy", new Promise((done) => setTimeout(() => { busy.ui.log("a printed line"); setTimeout(done, 120); }, 250)));
  assert.match(plain(busy.output.text), /a printed line\n[^\n]*Busy/, "it goes above the bar");
  await assert.rejects(terminal().ui.during("Bad", Promise.reject(new Error("no"))), /no/);
});
