// `node install.mjs`: asks where T3 Code is used, then sets Lipp Code up there. A later run
// asks nothing and brings what is installed up to date.
//
//   (nothing)          ask, or update what is there
//   desktop | browser  only that one
//   check              say what a run would do; writes nothing
//   remove             undo everything
//   app <path>         only this T3 Code desktop app
//   help | version     words about it; writes nothing
import { homedir } from "node:os";
import { browserData, copyText, extensionFolder, extensionId, findBrowsers, lastRan, openBrowser, readInstalled, removeExtension, writeExtension } from "./browsers.mjs";
import { readChoice, settingsFile } from "./frontend.mjs";
import { install } from "./install.mjs";
import { StampError, appPlaces, dataFolder, findApps, refuse } from "./stamp.mjs";
import { Cancelled, createUi } from "./ui.mjs";

const T3_URL = "https://app.t3.codes";

const HELP = `Lipp Code: an unofficial add-on for T3 Code.

  node install.mjs            set it up, or update what is there
  node install.mjs browser    only your browser
  node install.mjs desktop    only the T3 Code desktop app (macOS and Windows, experimental)
  node install.mjs check      say what a run would do; changes nothing
  node install.mjs remove     undo everything
  node install.mjs app <path> a T3 Code desktop app in an unusual place
  node install.mjs version    the newest version, and yours

More: https://github.com/lippdev/lipp-code`;

/** Returns the exit code: 0 fine, 1 refused, 2 `check` found something to do, 130 stopped. */
export async function setup(args, {
  desktop, browser: extension, platform = process.platform, home = homedir(), env = process.env, nodeVersion = process.versions.node, isRoot = process.getuid?.() === 0,
  terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY), ui = createUi(), places, find = findBrowsers, open = openBrowser, copy = copyText, ran = lastRan, now = Date.now, desktopSetup = install,
}) {
  const { log, paint } = ui;
  const system = { platform, home, env };
  const hasDesktop = platform === "darwin" || platform === "win32";
  const data = browserData(system);
  const runDesktop = (words, say = log) => desktopSetup(words, { payload: desktop, platform, home, env, nodeVersion, isRoot, terminal, log: say, during: ui.during, ...(places && { places }) });

  /** What needs doing by hand, for one browser. */
  const steps = (browser, folder, copied, mark = "") => {
    const tick = (what) => (copied === what ? paint.green(" ✓") : "");
    const pick = platform === "darwin" ? "Click Load unpacked, press Cmd+Shift+G, paste, Return, Select" : "Click Load unpacked, paste this folder, Select Folder";
    return [
      "", `  ${paint.bold("Lipp Code is ready.")} ${browser.name} lets only you add an extension, so do this once:`, "",
      `  ${paint.blue("1")}  Paste this in a new tab and press Enter`, `     ${paint.bold(browser.page)}`,
      `  ${paint.blue("2")}  Turn on Developer mode`,
      `  ${paint.blue("3")}  ${pick}`, `     ${paint.bold(folder)}`,
      ...(browser.snap ? [`     ${browser.name} is a Snap, which cannot open hidden folders. If it does not show up, copy it:`, `     cp -r "${folder}" ~/lipp-code   (again after each update)`] : []), "",
      ...(mark ? [
        `  ${mark}  ${browser.profiles ? `Waiting for Lipp Code in ${browser.name}` : "Press d when Lipp Code is in the list"}`,
        `  ${paint.dim("Enter copies the folder")}${tick("folder")}${paint.dim(" · a copies the address")}${tick("page")}${paint.dim(" · d done · q later")}`,
      ] : []),
    ];
  };

  /** `update` only refreshes the files; otherwise the person is helped to load them. */
  async function runBrowser({ update = false } = {}) {
    const { folder, version, before } = await ui.during("Lipp Code for your browser", writeExtension(data, extension));
    if (before) {
      log(before === version ? `  Lipp Code ${version} for your browser is up to date.` : `  Lipp Code for your browser went from ${before} to ${version}. It reloads itself within a minute.`);
    }
    if (update) return 0;
    const found = await find(system);
    if (!found.length) {
      log("\n  No browser that can run Lipp Code was found. It needs Chrome, Edge, Brave, Helium, Ardia, Arc or another Chromium browser.");
      log(`  Then open its extensions page, turn on Developer mode, click Load unpacked and choose:\n  ${folder}`);
      return 1;
    }
    if (!terminal) { for (const line of steps(found[0], folder)) log(line); return 0; }
    const id = extensionId(JSON.parse(extension.get("manifest.json").toString("utf8")).key);
    const LATER = {};
    const picked = await ui.choose("Add Lipp Code to which browser?", [
      ...found.map((browser) => ({ value: browser, label: browser.name, note: browser.isDefault ? "your default" : "" })),
      { value: LATER, label: "Not now", note: "keeps the files" },
    ]);
    if (picked === LATER) { log(`\n  The files are in ${folder}`); return 0; }
    log(paint.dim("  It can read and change pages on app.t3.codes, and no other site."));
    if (await ran(picked, id)) log(`  ${picked.name} has had Lipp Code before. Loading this copy replaces that one; your settings stay.`);

    const started = now();
    let copied = await copy(picked.page, system) ? "page" : "";
    if (!await open(picked)) log(`  Open ${picked.name} yourself.`);
    const copyAs = (what, text) => async () => { if (await copy(text, system)) copied = what; else log(`  Your clipboard is not available here. Copy this by hand:\n  ${text}`); };
    const how = await ui.waitFor((mark) => steps(picked, folder, copied, mark), {
      until: async () => (await ran(picked, id)) > started,
      actions: { return: copyAs("folder", folder), enter: copyAs("folder", folder), a: copyAs("page", picked.page), d: () => "seen" },
    });
    if (how !== "seen") { log(`\n  Finish it any time: the files stay in\n  ${folder}`); return 0; }
    const opened = await open(picked, T3_URL);
    log(`\n  ${paint.green("✓")} ${paint.bold(`Lipp Code is running in ${picked.name}.`)} ${opened ? "Opening T3 Code." : `Open or reload ${T3_URL} there.`}`);
    log(paint.dim("  Download the latest install.mjs and run it again to update. Lipp Code then reloads itself."));
    return 0;
  }

  async function remove() {
    const gone = await removeExtension(data);
    if (gone) log("Deleted Lipp Code's extension files. Also click Remove on Lipp Code in your browser's extensions page.");
    if (hasDesktop) return await runDesktop(["remove"], (line) => { if (!gone || line !== "Nothing to remove.") log(line); });
    if (!gone) log("Nothing to remove.");
    return 0;
  }

  async function check() {
    const installed = await readInstalled(data);
    const { version } = JSON.parse(extension.get("manifest.json").toString("utf8"));
    if (installed) log(`Browser: Lipp Code ${installed.version}${installed.version === version ? "" : `, and ${version} is out`}. ${extensionFolder(data)}`);
    const stale = installed && installed.version !== version;
    if (!hasDesktop) { if (!installed) log(`Lipp Code is not in a browser here. ${version} is ready: run node install.mjs.`); return installed && !stale ? 0 : 2; }
    // Only in the browser, on a computer without the desktop app: nothing is missing.
    if (installed && !(await findApps({ platform, places: places ?? appPlaces(system) })).length) return stale ? 2 : 0;
    if (!installed && !(await findApps({ platform, places: places ?? appPlaces(system) })).length) { log(`Lipp Code is not in a browser here, and there is no T3 Code desktop app. ${version} is ready: run node install.mjs.`); return 2; }
    const code = await runDesktop(["check"]);
    return code || (stale ? 2 : 0);
  }

  try {
    const asked = (args[0] ?? "").replace(/^-+/, "");
    if (["help", "h", "?"].includes(asked)) { log(HELP); return 0; }
    if (["version", "v"].includes(asked)) {
      const installed = await readInstalled(data).catch(() => null);
      log(`${JSON.parse(extension.get("manifest.json").toString("utf8")).version}${installed ? ` (yours, in the browser: ${installed.version})` : ""}`);
      return 0;
    }
    if (Number(nodeVersion.split(".")[0]) < 20) refuse(`Lipp Code needs Node 20 or newer. This is Node ${nodeVersion}. Get a newer one from https://nodejs.org.`);
    if (isRoot) refuse("Run this without sudo, as the person who uses T3 Code.");
    const [first, ...rest] = args.map((word) => word.replace(/^--(?=[a-z]+$)/, ""));
    if (first === "app" || (first === "desktop" && hasDesktop)) return await runDesktop(first === "app" ? args : rest);
    if (first === "desktop") refuse("Lipp Code supports the T3 Code desktop app on macOS and Windows. On Linux, use: node install.mjs browser");
    if (first && rest.length) refuse(`Use ${first} on its own.`);
    if (first === "browser") return await runBrowser();
    if (first === "check") return await check();
    if (first === "remove") return await remove();
    if (first) refuse(`Unknown word "${args[0]}". Use desktop, browser, check, remove or app <path>, or nothing. node install.mjs help says more.`);

    // A later run: bring what is there up to date, with no question.
    const installed = await readInstalled(data);
    const inDesktop = hasDesktop && (await readChoice(settingsFile(system).file, dataFolder(system))).kind === "ours";
    if (installed || inDesktop) {
      const codes = [];
      if (inDesktop) codes.push(await runDesktop([]));
      if (installed) codes.push(await runBrowser({ update: true }));
      log(paint.dim(installed ? `\n${inDesktop || !hasDesktop ? "" : "  For the desktop app too: node install.mjs desktop\n"}  To load it in a browser: node install.mjs browser` : "\n  For your browser too: node install.mjs browser"));
      return Math.max(...codes);
    }
    // Both looks run while the menu is not up yet; together they take a few milliseconds.
    const [apps, browsers] = await Promise.all([hasDesktop ? findApps({ platform, places: places ?? appPlaces(system) }).catch(() => []) : [], find(system)]);
    if (!hasDesktop) return await runBrowser();
    // Nobody to ask: the desktop app, or the browser where there is no such app.
    if (!terminal) return apps.length || !browsers.length ? await runDesktop([]) : await runBrowser();
    const where = await ui.choose("Where do you use T3 Code?", [
      { value: ["desktop"], label: "Desktop app", note: apps.length ? apps.map(({ name }) => name).join(", ") : "not found on this computer" },
      { value: ["browser"], label: "Browser", note: browsers.length ? `${browsers[0].name}${browsers[0].isDefault ? ", your default" : ""}` : "needs a Chromium browser" },
      { value: ["desktop", "browser"], label: "Both", note: "" },
    ], { start: apps.length ? 0 : 1, intro: "Usage graphs, three backgrounds and native T3 groups. Unofficial." });
    let code = 0;
    if (where.includes("browser")) code = await runBrowser();
    if (where.includes("desktop")) code = Math.max(code, await runDesktop([]));
    return code;
  } catch (error) {
    if (error instanceof Cancelled) { log(`\n${error.message}`); return 130; }
    // Never a stack trace: run from the one-line command, it would print this whole file.
    log(error instanceof StampError ? error.message : `Lipp Code stopped: ${error?.message ?? error}`);
    return 1;
  }
}
