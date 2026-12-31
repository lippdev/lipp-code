#!/usr/bin/env node
// Makes a copy of T3 Code's own web client with Lipp Code added, for the desktop
// app's View > Use Custom Frontend menu. Guide: README.md (docs/desktop.md).
//
//   node stamp.mjs            make or refresh the folder for each T3 Code app found
//   node stamp.mjs --check    report only, write nothing (exit 0: current, 2: needs a run)
//   node stamp.mjs --remove   delete the folders this script made
//   --app <path>              only this app (macOS: the .app; Windows: its install folder)
//   --force                   make the folder again even if it is current
//
// It only reads the installed app. The copy goes to your own data folder:
//   macOS    ~/Library/Application Support/t3plus-desktop/<app name>
//   Windows  %LOCALAPPDATA%\t3plus-desktop\<app name>
//
// One file with no dependencies, so it runs from the release ZIP with plain Node 20+.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";

/** A problem to tell the user about, without a stack trace. */
export class StampError extends Error {}
export const refuse = (message) => { throw new StampError(message); };

/** Custom frontends first shipped in this version. */
const OLDEST = [0, 1, 16];
const CLIENT = ["apps", "server", "dist", "client"];
/** In every folder this script makes; nothing without it is ever replaced or deleted. */
export const MARKER = "t3plus-desktop.json";
const MADE_BY = "t3plus tools/desktop/stamp.mjs";
const PAYLOAD_DIR = "t3plus";
const MAX_HEADER = 64 * 1024 * 1024;
const MAX_FILE = 512 * 1024 * 1024;

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
export const isInside = (parent, child) => {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

// ---------- The installed app ----------

/** macOS bundles: Stable has shipped as "T3 Code (Beta)", Nightly as "T3 Code (Nightly)". */
const MAC_APP = /^T3 Code(?: \([A-Za-z0-9 ]+\))?\.app$/;
const WINDOWS_EXE = /^T3 Code(?: \([A-Za-z0-9 ]+\))?\.exe$/;

/** Where an app keeps its client, or null when `path` is not a T3 Code app. */
async function describeApp(path, platform) {
  if (platform === "darwin") {
    if (!MAC_APP.test(basename(path))) return null;
    const archive = join(path, "Contents", "Resources", "app.asar");
    return { path, name: basename(path, ".app"), archive, found: existsSync(archive) };
  }
  const exe = (await readdir(path).catch(() => [])).find((name) => WINDOWS_EXE.test(name));
  if (!exe) return null;
  const archive = join(path, "resources", "server.asar");
  return { path, name: basename(exe, ".exe"), archive, found: existsSync(archive) };
}

/** Folders to look in. */
export function appPlaces({ platform, home, env }) {
  if (platform === "darwin") return ["/Applications", join(home, "Applications")];
  return [env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs"), env.ProgramFiles].filter(Boolean);
}

export async function findApps({ platform, places, app }) {
  if (app) {
    const described = await describeApp(resolve(app), platform);
    return described ? [described] : refuse(`${resolve(app)} is not a T3 Code app.`);
  }
  const paths = [];
  for (const place of places) {
    if (platform === "darwin") paths.push(...(await readdir(place).catch(() => [])).filter((name) => MAC_APP.test(name)).sort().map((name) => join(place, name)));
    else paths.push(join(place, "t3code"));
  }
  return (await Promise.all(paths.map((path) => describeApp(path, platform)))).filter(Boolean);
}

// ---------- Reading its archive (Electron's asar format) ----------

const unexpected = (what) => refuse(`This T3 Code app is not laid out as expected (${what}). Nothing was changed. A newer Lipp Code may support it.`);

async function readExactly(handle, length, position) {
  const buffer = Buffer.alloc(length);
  let read = 0;
  while (read < length) {
    const { bytesRead } = await handle.read(buffer, read, length - read, position + read);
    if (!bytesRead) unexpected("its archive is cut short");
    read += bytesRead;
  }
  return buffer;
}

/** The archive's file tree. `read(entry, path)` returns one file, checked against the archive's own SHA-256. */
async function openArchive(path) {
  const handle = await open(path, "r");
  try {
    const { size } = await handle.stat();
    const prefix = await readExactly(handle, 16, 0);
    const [four, headerSize, , jsonSize] = [0, 4, 8, 12].map((at) => prefix.readUInt32LE(at));
    if (four !== 4 || jsonSize < 2 || jsonSize > headerSize || headerSize > MAX_HEADER || 8 + headerSize > size) unexpected("its archive has an unknown format");
    const header = await readExactly(handle, jsonSize, 16);
    let tree;
    try { tree = JSON.parse(header.toString("utf8")); } catch { unexpected("its archive has an unreadable index"); }
    const base = 8 + headerSize;
    return {
      tree,
      id: sha256(header),
      async read(entry, name) {
        if (!Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > MAX_FILE) unexpected(`${name} has no valid size`);
        let data;
        if (entry.unpacked) {
          const file = join(`${path}.unpacked`, ...name.split("/"));
          data = await readFile(file).catch(() => unexpected(`${name} is missing`));
          if (data.length !== entry.size) unexpected(`${name} has the wrong size`);
        } else {
          const offset = Number(entry.offset);
          if (typeof entry.offset !== "string" || !Number.isSafeInteger(offset) || offset < 0 || base + offset + entry.size > size) unexpected(`${name} has no valid position`);
          data = await readExactly(handle, entry.size, base + offset);
        }
        const { algorithm, hash } = entry.integrity ?? {};
        if (algorithm !== "SHA256" || typeof hash !== "string") unexpected(`${name} has no checksum`);
        if (sha256(data) !== hash.toLowerCase()) refuse(`${name} in the T3 Code app does not match its checksum. If T3 Code is updating, run this again afterwards.`);
        return data;
      },
      close: () => handle.close(),
    };
  } catch (error) {
    await handle.close();
    throw error;
  }
}

const entryAt = (tree, parts) => parts.reduce((node, part) => (node?.files && Object.hasOwn(node.files, part) ? node.files[part] : undefined), tree);

/** Every file under a folder entry, as [relative path, entry]. Names that could leave the folder are refused. */
function listFiles(node, prefix = "") {
  return Object.entries(node.files).flatMap(([name, entry]) => {
    // Also Windows' reserved characters, and names that differ there only by a trailing dot or space.
    if (!name || name === "." || name === ".." || /[\\/:*?"<>|\u0000-\u001f]|[. ]$/.test(name)) unexpected("it has an unsafe file name");
    if (entry?.link !== undefined) unexpected("its client has a link");
    return entry?.files ? listFiles(entry, `${prefix}${name}/`) : [[`${prefix}${name}`, entry]];
  });
}

function checkVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/.exec(version ?? "");
  if (!match) unexpected("it has no version");
  const parts = match.slice(1).map(Number);
  const at = parts.findIndex((part, i) => part !== OLDEST[i]);
  if (at >= 0 && parts[at] < OLDEST[at]) refuse(`T3 Code ${version} has no custom frontends. Update it to ${OLDEST.join(".")} or newer.`);
}

/** Opens the app's archive and finds the client in it. The caller closes `archive`. */
async function openClient(app) {
  if (!app.found) unexpected(`${basename(app.archive)} is missing`);
  const archive = await openArchive(app.archive);
  try {
    const manifest = entryAt(archive.tree, ["package.json"]);
    if (!manifest || manifest.files) unexpected("it has no package.json");
    let info;
    try { info = JSON.parse((await archive.read(manifest, "package.json")).toString("utf8")); } catch (error) {
      if (error instanceof StampError) throw error;
      unexpected("its package.json is unreadable");
    }
    if (!/^t3code(?:-server)?$/.test(info?.name ?? "")) unexpected("its package.json names another app");
    checkVersion(info.version);
    const client = entryAt(archive.tree, CLIENT);
    if (!client?.files) unexpected("its web client is missing");
    if (!client.files["index.html"] || !client.files.assets?.files) unexpected("its web client has no index.html or assets");
    if (Object.hasOwn(client.files, PAYLOAD_DIR) || Object.hasOwn(client.files, MARKER)) unexpected("its web client already has Lipp Code files");
    return { archive, client, version: info.version };
  } catch (error) {
    await archive.close();
    throw error;
  }
}

// ---------- Lipp Code's own files ----------

/** Beside this script in the release, or in dist-desktop/ of a checkout. */
async function findPayload() {
  const here = dirname(fileURLToPath(import.meta.url));
  const found = [join(here, PAYLOAD_DIR), join(here, "..", "..", "dist-desktop", PAYLOAD_DIR)].find((path) => existsSync(join(path, "files.json")));
  return found ?? refuse("Lipp Code's files are missing. Unzip the whole lipp-code-desktop release, or run npm run build:desktop in a checkout.");
}

/** Reads Lipp Code's files, from a folder or a Map of name -> content, and checks each one against files.json. */
export async function loadPayload(source) {
  const read = async (name) => (source instanceof Map ? source.get(name) ?? Promise.reject(new Error(name)) : readFile(join(source, ...name.split("/"))));
  const damaged = (what) => refuse(`Lipp Code's own files are damaged (${what}). Download the release again. Nothing was changed.`);
  const listing = await read("files.json").catch(() => damaged("files.json is missing"));
  let info;
  try { info = JSON.parse(listing.toString("utf8")); } catch { damaged("files.json is unreadable"); }
  if (info?.name !== "t3plus" || typeof info.version !== "string" || !info.files || typeof info.files !== "object") damaged("files.json is not Lipp Code's");
  const files = new Map([["files.json", listing]]);
  for (const [name, hash] of Object.entries(info.files)) {
    if (!/^[\w-]+(?:[./][\w-]+)*$/.test(name)) damaged("a file has an unsafe name");
    const data = await read(name).catch(() => damaged(`${name} is missing`));
    if (sha256(data) !== hash) damaged(`${name} was changed`);
    files.set(name, data);
  }
  for (const needed of ["content.js", "content.css"]) if (!files.has(needed)) damaged(`${needed} is missing`);
  try { new Script(files.get("content.js").toString("utf8"), { filename: "content.js" }); } catch { damaged("content.js does not parse"); }
  return { version: info.version, id: sha256(listing), files };
}

const TAGS = `<link rel="stylesheet" href="/${PAYLOAD_DIR}/content.css" /><script src="/${PAYLOAD_DIR}/content.js"></script>`;

/**
 * T3's index.html with Lipp Code loaded first, as an extension's content script is:
 * before T3's own styles, so equal rules resolve the same way.
 */
export function addTags(html) {
  if (html.includes(`/${PAYLOAD_DIR}/`)) unexpected("its page already loads Lipp Code");
  if (!/<div id="root"/.test(html) || !/<script type="module"[^>]* src="\/assets\//.test(html) || !html.includes("</head>")) unexpected("its page has changed");
  const at = /<meta charset="[^"]+"\s*\/?>/i.exec(html);
  if (!at || at.index > html.indexOf("</head>")) unexpected("its page has changed");
  const end = at.index + at[0].length;
  return html.slice(0, end) + TAGS + html.slice(end);
}

// ---------- The folder this script makes ----------

export function dataFolder({ platform, home, env }) {
  if (platform === "darwin") return join(home, "Library", "Application Support", "t3plus-desktop");
  if (!env.LOCALAPPDATA) refuse("LOCALAPPDATA is not set, so there is no place for the folder.");
  return join(env.LOCALAPPDATA, "t3plus-desktop");
}

/** "T3 Code (Nightly)" -> "t3-code-nightly". It stays the same when the app updates, so the choice in T3 does too. */
const folderName = (app) => app.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const folderFor = (data, app) => join(data, folderName(app));

/** The marker of a folder this script made; null when there is no folder; refuses anything else. */
async function readMarker(folder) {
  const info = await lstat(folder).catch(() => null);
  if (!info) return null;
  let marker = null;
  if (info.isDirectory()) try { marker = JSON.parse(await readFile(join(folder, MARKER), "utf8")); } catch { /* refused below */ }
  if (marker?.madeBy !== MADE_BY) refuse(`${folder} was not made by this script, so it was left alone. Move it away and run this again.`);
  return marker;
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** Windows briefly refuses to move a folder another program is reading. */
async function move(from, to) {
  for (let attempt = 1; ; attempt += 1) {
    try { return await rename(from, to); } catch (error) {
      if (attempt >= 10 || !["EPERM", "EACCES", "EBUSY", "ENOTEMPTY"].includes(error.code)) throw error;
      await pause(attempt * 50);
    }
  }
}

/** Puts `fresh` where `folder` is. The old folder comes back if that fails. */
async function swap(fresh, folder, log) {
  const old = `${folder}.old`;
  // Left by an interrupted run. If only the old copy survived, it is the one in use.
  if (await readMarker(old)) {
    if (await readMarker(folder)) await rm(old, { recursive: true, force: true });
    else await move(old, folder);
  }
  const replacing = Boolean(await readMarker(folder));
  try {
    if (replacing) await move(folder, old);
    try { await move(fresh, folder); } catch (error) {
      if (replacing) await move(old, folder);
      throw error;
    }
  } catch (error) {
    refuse(`Could not replace ${folder} (${error.code ?? error.message}). The previous copy is still in place. Close T3 Code and run this again.`);
  }
  if (replacing) await rm(old, { recursive: true, force: true, maxRetries: 5 }).catch(() => log(`Note: could not delete ${old}. The next run will.`));
}

/** Runs `work` on every item, 24 at a time. The first failure stops the rest before it is thrown. */
async function each(items, work) {
  const waiting = [...items];
  let failed = null;
  await Promise.all(Array.from({ length: 24 }, async () => {
    while (waiting.length && !failed) await work(waiting.shift()).catch((error) => { failed ??= { error }; });
  }));
  if (failed) throw failed.error;
}

/** Every file is there with the bytes it should have, and nothing else is. */
async function verifyFolder(folder, expected) {
  const seen = new Set();
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  await each(entries.filter((entry) => !entry.isDirectory()), async (entry) => {
    const path = join(entry.parentPath ?? entry.path, entry.name);
    const name = relative(folder, path).split(sep).join("/");
    if (!expected.has(name) || sha256(await readFile(path)) !== expected.get(name)) refuse(`The new copy failed its check (${name}). Nothing was changed.`);
    seen.add(name);
  });
  if (seen.size !== expected.size) refuse("The new copy failed its check (a file is missing). Nothing was changed.");
  const html = await readFile(join(folder, "index.html"), "utf8");
  for (const [, url] of html.matchAll(/(?:src|href)="\/([^"?#]+)"/g)) if (!expected.has(url)) refuse(`The new copy failed its check (its page needs ${url}). Nothing was changed.`);
}

async function writeCopy({ archive, client, version }, payload, fresh) {
  const expected = new Map();
  const put = async (name, data) => {
    const path = join(fresh, ...name.split("/"));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data, { flag: "wx" });
    expected.set(name, sha256(data));
  };
  // First, so --remove also recognizes a copy that was interrupted.
  await put(MARKER, Buffer.from(`${JSON.stringify({ madeBy: MADE_BY, t3Version: version, t3plusVersion: payload.version, client: archive.id, payload: payload.id }, null, 2)}\n`));
  await each(listFiles(client), async ([name, entry]) => {
    let data = await archive.read(entry, [...CLIENT, name].join("/"));
    if (name === "index.html") data = Buffer.from(addTags(data.toString("utf8")));
    await put(name, data);
  });
  await each(payload.files, ([name, data]) => put(`${PAYLOAD_DIR}/${name}`, data));
  await verifyFolder(fresh, expected);
  return expected.size;
}

export async function stampApp(app, { payload, data, check, force, log }) {
  const opened = await openClient(app);
  try {
    const { archive, client, version } = opened;
    const folder = folderFor(data, app);
    if (isInside(await realpath(app.path), folder)) refuse("The copy would be inside the installed app.");
    const marker = await readMarker(folder);
    const current = marker?.client === archive.id && marker?.payload === payload.id && existsSync(join(folder, "index.html"));
    log(`${app.name} ${version}`);
    log(`  App:    ${app.path}`);
    log(`  Folder: ${folder}`);
    if (check) {
      // Everything that can be refused without writing.
      const files = listFiles(client);
      for (const [name, entry] of files) if (entry.unpacked && !existsSync(join(`${app.archive}.unpacked`, ...CLIENT, ...name.split("/")))) unexpected(`${name} is missing`);
      addTags((await archive.read(client.files["index.html"], "index.html")).toString("utf8"));
      log(current ? "  Current." : marker ? `  Needs a run: made from T3 Code ${marker.t3Version} and Lipp Code ${marker.t3plusVersion}.` : `  Not made yet (${files.length} client files).`);
      return current;
    }
    if (current && !force) {
      log("  Already current.");
      return true;
    }
    await mkdir(data, { recursive: true });
    await chmod(data, 0o700).catch(() => {});
    const fresh = join(data, `.new-${folderName(app)}-${process.pid}`);
    try {
      await mkdir(fresh);
      const count = await writeCopy(opened, payload, fresh);
      // An update during the copy replaces the archive.
      const again = await openArchive(app.archive);
      await again.close();
      if (again.id !== archive.id) refuse("T3 Code was updated during the copy. Run this again.");
      await swap(fresh, folder, log);
      log(`  Done: ${count} files, Lipp Code ${payload.version}.`);
    } finally {
      await rm(fresh, { recursive: true, force: true, maxRetries: 5 });
    }
    return true;
  } finally {
    await opened.archive.close();
  }
}

export async function removeCopies({ data, only, log }) {
  let removed = 0;
  let kept = 0;
  for (const name of (await readdir(data).catch(() => [])).sort()) {
    const folder = join(data, name);
    if (only && ![only, `${only}.old`].includes(name)) continue;
    try {
      await readMarker(folder);
      await rm(folder, { recursive: true, force: true, maxRetries: 5 });
      log(`Removed ${folder}`);
      removed += 1;
    } catch (error) {
      if (!(error instanceof StampError)) throw error;
      log(`Left alone, not made by this script: ${folder}`);
      kept += 1;
    }
  }
  if (!removed && !kept) log("Nothing to remove.");
  else if (!kept) await rmdir(data).catch(() => {}); // only when empty
}

const NEXT_STEPS = `
Next, in T3 Code:
  1. View > Use Custom Frontend...  (Windows: tap Alt to show the menu)
  2. Paste the folder path above and choose Trust and Use.
A custom frontend has T3 Code's full access. To undo: View > Restore Bundled Frontend.
You choose the folder once. Run this script again after each T3 Code or Lipp Code update.`;

function parseArgs(args) {
  const options = { check: false, remove: false, force: false, app: null };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--check" || arg === "--remove" || arg === "--force") options[arg.slice(2)] = true;
    else if (arg === "--app" && args[i + 1]) options.app = args[i += 1];
    else refuse(`Unknown option ${arg}. Use --check, --remove, --force or --app <path>.`);
  }
  if (options.check && options.remove) refuse("Use --check or --remove, not both.");
  return options;
}

/** Returns the exit code: 0 done or current, 1 refused, 2 `--check` found something to do. */
export async function main(args, { platform = process.platform, home = homedir(), env = process.env, places, payloadFolder, log = console.log } = {}) {
  try {
    const options = parseArgs(args);
    if (platform !== "darwin" && platform !== "win32") refuse("This script supports macOS and Windows.");
    const data = dataFolder({ platform, home, env });
    if (options.remove) {
      // The app may be gone already, so its folder name comes from its path.
      const only = options.app ? folderName((await describeApp(resolve(options.app), platform)) ?? refuse(`${resolve(options.app)} is not a T3 Code app.`)) : null;
      await removeCopies({ data, only, log });
      return 0;
    }
    const payload = await loadPayload(payloadFolder ?? (await findPayload()));
    const apps = await findApps({ platform, places: places ?? appPlaces({ platform, home, env }), app: options.app });
    if (!apps.length) refuse("No T3 Code app found. Pass its location with --app <path>.");
    let failed = 0;
    let stale = 0;
    for (const app of apps) {
      try {
        if (!(await stampApp(app, { ...options, payload, data, log }))) stale += 1;
      } catch (error) {
        if (!(error instanceof StampError)) throw error;
        log(`${app.name}: ${error.message}`);
        failed += 1;
      }
    }
    if (!options.check && failed < apps.length) log(NEXT_STEPS);
    return failed ? 1 : stale ? 2 : 0;
  } catch (error) {
    if (!(error instanceof StampError)) throw error;
    log(error.message);
    return 1;
  }
}

// install.mjs bundles this file and calls its parts itself (build.mjs defines __T3PLUS_INSTALLER__).
if (typeof __T3PLUS_INSTALLER__ === "undefined" && process.argv[1] && (await realpath(process.argv[1]).catch(() => "")) === (await realpath(fileURLToPath(import.meta.url)))) process.exitCode = await main(process.argv.slice(2));
