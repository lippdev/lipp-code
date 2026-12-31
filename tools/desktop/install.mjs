// Installs Lipp Code in T3's desktop app (docs/desktop.md). setup.mjs runs it as part of
// `node install.mjs`; build.mjs bundles both, with Lipp Code's own files, into the release's install.mjs.
//
//   (nothing)   install, or update what is there
//   check       say what a run would do; writes nothing
//   remove      put T3's own interface back and delete the copies
//   app <path>  only this T3 Code app
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { createInterface } from "node:readline/promises";
import { isAppRunning, listProcesses, openApp, readChoice, saveChoice, settingsFile } from "./frontend.mjs";
import { StampError, appPlaces, dataFolder, findApps, folderFor, loadPayload, refuse, removeCopies, stampApp } from "./stamp.mjs";

const POLL_MS = 1500;
const QUIT_WAIT_MS = 10 * 60 * 1000;
const RELOAD_NOTICE_MS = 5000;

const WARNING = `
WARNING: this gives Lipp Code the full access T3 Code has.
It can read your conversations, reach your connected computers and run commands
on them. That includes later changes to Lipp Code, which T3 Code will not ask about.
Lipp Code is unofficial and not made by the T3 Code team. Use it at your own risk.`;

/** One line from the person at the terminal; "" when they close it. */
async function askTerminal(question) {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await Promise.race([lines.question(question).catch(() => ""), new Promise((done) => lines.once("close", () => done("")))]);
  } finally { lines.close(); }
}

function parseWords(args) {
  const options = { check: false, remove: false, app: null };
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i].replace(/^--/, "");
    if (word === "check" || word === "remove") options[word] = true;
    else if (word === "app" && args[i + 1]) options.app = args[i += 1];
    else refuse(`Unknown word "${args[i]}". Use check, remove or app <path>, or nothing to install.`);
  }
  if (options.remove && (options.check || options.app)) refuse("Use remove on its own.");
  return options;
}

const manualSteps = (folder) => `
To choose it yourself, in T3 Code:
  1. View > Use Custom Frontend...  (Windows: tap Alt to show the menu)
  2. Paste this path, then choose Trust and Use:
     ${folder}
A custom frontend has T3 Code's full access: it can read conversations, reach
connected computers and run commands, also after later changes.`;

const UNDO = `
To undo: in T3 Code, View > Restore Bundled Frontend. To remove everything, run the
same command with the word remove after it.
Run the command again after each T3 Code or Lipp Code update.`;

/** Returns the exit code: 0 fine, 1 refused, 2 `check` found something to do. */
export async function install(args, {
  payload: files, platform = process.platform, home = homedir(), env = process.env, places, nodeVersion = process.versions.node,
  isRoot = process.getuid?.() === 0, terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY), ask = askTerminal, log = console.log,
  processes = () => listProcesses({ platform, env }), openIt = (app) => openApp(app, { platform, env }),
  wait = (ms) => new Promise((done) => setTimeout(done, ms)), during = (_label, work) => work,
} = {}) {
  /** True, false, or null when the system would not say. */
  const running = () => processes().then((commands) => isAppRunning(commands, platform), () => null);

  /** Waits for the person to quit T3 Code. Refuses instead of going on while it runs. */
  async function untilQuit() {
    let state = await running();
    if (state === null) refuse("Could not tell whether T3 Code is running, so its settings were left alone.");
    if (!state) return false;
    if (!terminal) refuse("T3 Code is running, so its settings were left alone. Quit it and run this in a terminal.");
    // T3 names itself in its terminals; quitting it would end this run as well.
    if (env.TERM_PROGRAM === "t3code") refuse("This is T3 Code's own terminal, which closes with the app. Run the command in Terminal or PowerShell instead.");
    log("\nT3 Code is open. Save any unsent text, then quit it (macOS: Cmd+Q). Waiting... (Ctrl+C stops)");
    for (let waited = 0; state !== false; waited += POLL_MS) {
      if (waited >= QUIT_WAIT_MS) refuse("T3 Code is still running, so its settings were left alone. Quit it and run the command again.");
      await wait(POLL_MS);
      state = await running();
    }
    return true;
  }

  async function reopen(app) {
    log(await openIt(app) ? `Opening ${app.name}.` : `Open ${app.name} yourself.`);
  }

  async function remove(data, settings) {
    if (settings.unsure) refuse(`This terminal sets T3CODE_HOME, so it is not clear which settings T3 Code uses. Run this where it is not set, or choose View > Restore Bundled Frontend in T3 Code and delete ${data}.`);
    let choice = await readChoice(settings.file, data);
    if (choice.kind === "unreadable") refuse(`${choice.file} was left alone because ${choice.why}, so nothing was removed. Choose View > Restore Bundled Frontend in T3 Code, then delete ${data}.`);
    let quit = false;
    if (choice.kind === "ours") {
      quit = await untilQuit();
      choice = await readChoice(settings.file, data); // the app may have saved while it closed
      if (choice.kind === "ours") {
        const backup = await saveChoice(choice, null);
        log(`T3 Code uses its own interface again. Its settings before this: ${backup}`);
      }
    }
    if (choice.kind === "other") log(`T3 Code uses another custom frontend, which was left alone: ${choice.label}`);
    await removeCopies({ data, only: null, log });
    if (quit) {
      const [app] = await findApps({ platform, places: places ?? appPlaces({ platform, home, env }) });
      if (app) await reopen(app);
    }
    return 0;
  }

  /** The app to set up. Stable and Nightly share the choice, so with both installed the person picks. */
  async function pickApp(apps) {
    if (apps.length === 1) return apps[0];
    log("\nT3 Code keeps one choice for all of these apps:");
    apps.forEach((app, i) => log(`  ${i + 1}. ${app.name}`));
    log("The others will show the same copy, which may not work well in them.");
    return apps[Number((await ask("Which one do you use? Type its number: ")).trim()) - 1] ?? null;
  }

  try {
    if (Number(nodeVersion.split(".")[0]) < 20) refuse(`Lipp Code needs Node 20 or newer. This is Node ${nodeVersion}. Get a newer one from https://nodejs.org.`);
    const options = parseWords(args);
    if (platform !== "darwin" && platform !== "win32") refuse("Lipp Code supports the T3 Code desktop app on macOS and Windows.");
    if (isRoot) refuse("Run this without sudo, as the person who uses T3 Code.");
    const data = dataFolder({ platform, home, env });
    const settings = settingsFile({ home, env });
    if (options.remove) return await remove(data, settings);

    const payload = await loadPayload(files);
    const found = await findApps({ platform, places: places ?? appPlaces({ platform, home, env }), app: options.app });
    if (!found.length) refuse("No T3 Code desktop app found. Install it from https://t3.codes, or add its location: app <path>.");
    const before = await readChoice(settings.file, data);

    // T3 ignores a saved folder that is not its real path, so compare and save real paths.
    const real = (folder) => realpath(folder).catch(() => folder);
    const inUse = (folder) => before.kind === "ours" && before.directory === folder;
    const ready = [];
    let failed = 0;
    let stale = 0;
    for (const app of found) {
      try {
        const folder = folderFor(data, app);
        const quiet = { payload, data, force: false };
        const current = await stampApp(app, { ...quiet, check: true, log: options.check ? log : () => {} });
        if (!current) stale += 1;
        if (options.check) { ready.push({ app, folder: await real(folder) }); continue; }
        if (!current && inUse(await real(folder)) && (await running()) !== false) {
          log(`T3 Code reloads its window in ${RELOAD_NOTICE_MS / 1000} seconds. Save unsent text first (Ctrl+C stops).`);
          await wait(RELOAD_NOTICE_MS);
        }
        await during(`Lipp Code for ${app.name}`, stampApp(app, { ...quiet, check: false, log }));
        ready.push({ app, folder: await real(folder) });
      } catch (error) {
        if (!(error instanceof StampError)) throw error;
        log(`${app.name}: ${error.message}`);
        failed += 1;
      }
    }
    const chosen = ready.find(({ folder }) => inUse(folder));
    if (options.check) {
      log(chosen ? `T3 Code uses ${chosen.folder}.` : "T3 Code does not use a Lipp Code copy yet.");
      return failed ? 1 : stale || !chosen ? 2 : 0;
    }
    if (!ready.length) return 1;
    if (chosen && before.usable) {
      log(`\nT3 Code already uses this copy${stale ? ", now up to date" : ""}.`);
      log(UNDO);
      return failed ? 1 : 0;
    }

    /** Leaves T3's settings alone and says how to do it by hand. */
    const byHand = (why, entries = ready) => {
      log(`\n${why}`);
      for (const { app, folder } of entries) log(`${entries.length > 1 ? `\n${app.name}:` : ""}${manualSteps(folder)}`);
    };
    if (settings.unsure) { byHand("This terminal sets T3CODE_HOME, so it is not clear which settings T3 Code uses. They were left alone."); return 1; }
    if (before.kind === "missing") { log("\nT3 Code has no settings yet. Open it once, quit it, then run the command again."); return 1; }
    if (before.kind === "unreadable") { byHand(`${before.file} was left alone because ${before.why}.`); return 1; }
    if (before.kind === "other") { byHand(`T3 Code already uses another custom frontend, which was left alone: ${before.label}`); return 1; }
    if (!terminal) { byHand("This is not a terminal, so nothing was changed in T3 Code."); return 0; }

    const picked = await pickApp(ready.map(({ app }) => app));
    if (!picked) { byHand("Nothing was changed in T3 Code."); return 0; }
    const entry = ready.find((candidate) => candidate.app === picked);
    const { app, folder } = entry;
    log(WARNING);
    if ((await ask(`\nUse Lipp Code in ${app.name}? Type yes to continue: `)).trim().toLowerCase() !== "yes") {
      byHand("Nothing was changed in T3 Code.", [entry]);
      return 0;
    }
    try {
      // T3 Code can install an update as it quits, which makes the copy old again.
      if (await untilQuit()) await stampApp(app, { payload, data, check: false, force: false, log: () => {} });
      if ((await running()) !== false) refuse("T3 Code was opened again, so its settings were left alone. Run the command again.");
    } catch (error) {
      if (!(error instanceof StampError)) throw error;
      byHand(error.message, [entry]);
      return 1;
    }
    // Read again: the app saves its window as it closes, and someone may have used its menu meanwhile.
    const now = await readChoice(settings.file, data);
    if (now.kind !== "none" && now.kind !== "ours") { byHand("T3 Code's settings changed meanwhile, so they were left alone.", [entry]); return 1; }
    const backup = await saveChoice(now, folder);
    log(`\nDone. ${app.name} will use Lipp Code. Its settings before this: ${backup}`);
    await reopen(app);
    log("Lipp Code has its own page in T3 Code's Settings.");
    log(UNDO);
    return failed ? 1 : 0;
  } catch (error) {
    // Never a stack trace: run from the one-line command, it would print this whole file.
    log(error instanceof StampError ? error.message : `Lipp Code stopped: ${error?.message ?? error}`);
    return 1;
  }
}
