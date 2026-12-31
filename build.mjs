// Builds the unpacked extension into dist/.
//   node build.mjs           one build
//   node build.mjs --watch   rebuild on change (reload the extension in chrome://extensions after)
//   node build.mjs --desktop the files for T3's desktop app, into dist-desktop/ and dist-install/ (docs/desktop.md)
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { pack } from "./tools/desktop/bundle.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, "dist");

async function copyStatic() {
  await cp(join(root, "manifest.json"), join(dist, "manifest.json"));
  await cp(join(root, "LICENSE"), join(dist, "LICENSE"));
  await cp(join(root, "presets"), join(dist, "presets"), { recursive: true });
  await cp(join(root, "src/styles/content.css"), join(dist, "content.css"));
  await cp(join(root, "assets"), join(dist, "assets"), { recursive: true });
  await cp(join(root, "icons"), join(dist, "icons"), { recursive: true, filter: (src) => !src.endsWith(".svg") });
}

const options = {
  entryPoints: {
    content: join(root, "src/content/index.js"),
    background: join(root, "src/background.js"),
  },
  outdir: dist,
  bundle: true,
  format: "iife",
  target: "chrome120",
  legalComments: "none",
  logLevel: "info",
};

// The desktop build is a folder anyone with Node can use without this repo:
// stamp.mjs, its guide, and t3plus/ (the same content script and styles, with
// src/desktop/chrome.js in place of the extension APIs). t3plus/files.json lists
// every file's SHA-256; stamp.mjs refuses a folder that does not match it.
async function buildDesktop() {
  const out = join(root, "dist-desktop");
  const payload = join(out, "t3plus");
  const { version } = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
  await rm(out, { recursive: true, force: true });
  await mkdir(payload, { recursive: true });
  await esbuild.build({
    ...options,
    entryPoints: { content: options.entryPoints.content },
    outdir: payload,
    inject: [join(root, "src/desktop/chrome.js")],
    define: { __T3PLUS_VERSION__: JSON.stringify(version) },
  });
  await cp(join(root, "src/styles/content.css"), join(payload, "content.css"));
  await cp(join(root, "assets"), join(payload, "assets"), { recursive: true });
  const files = {};
  for (const entry of await readdir(payload, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[relative(payload, path).split(sep).join("/")] = createHash("sha256").update(await readFile(path)).digest("hex");
  }
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
  await writeFile(join(payload, "files.json"), `${JSON.stringify({ name: "t3plus", version, files: sorted }, null, 2)}\n`);
  await cp(join(root, "tools/desktop/stamp.mjs"), join(out, "stamp.mjs"));
  await cp(join(root, "docs/desktop.md"), join(out, "README.md"));
  await cp(join(root, "LICENSE"), join(out, "LICENSE"));
  await cp(join(root, "presets"), join(out, "presets"), { recursive: true });
  console.log(`Lipp Code: built ${out}`);
  await buildExtension();
  await buildInstaller({ desktop: await readFolder(payload), browser: await readFolder(dist) });
}

/** Every file in a folder: name with forward slashes -> bytes, in a fixed order. */
async function readFolder(folder) {
  const entries = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
  const names = entries.map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/")).sort();
  return new Map(await Promise.all(names.map(async (name) => [name, await readFile(join(folder, name))])));
}

// dist-install/install.mjs: one file that the one-line command downloads and runs
// (src/desktop/command.js). It holds stamp.mjs, exactly the t3plus/ files above for
// the desktop app, and dist/ for browsers.
async function buildInstaller(sets) {
  const outfile = join(root, "dist-install/install.mjs");
  await rm(dirname(outfile), { recursive: true, force: true });
  await esbuild.build({
    entryPoints: [join(root, "tools/desktop/entry.mjs")],
    outfile,
    bundle: true,
    platform: "node",
    banner: { js: (await readFile(join(root, "LICENSE"), "utf8")).split(/\r?\n/).map(line => "// " + line).join("\n") },
    format: "esm",
    target: "node18", // so an old Node gets install.mjs's own message
    legalComments: "none",
    logLevel: "info",
    define: { __T3PLUS_INSTALLER__: "true", __T3PLUS_FILES__: JSON.stringify(pack(sets)) },
  });
  console.log(`Lipp Code: built ${outfile}`);
}

async function buildExtension() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });
  await copyStatic();
  await esbuild.build(options);
  console.log(`Lipp Code: built ${dist}`);
}

if (process.argv.includes("--desktop")) {
  await buildDesktop();
  process.exit(0);
}

if (process.argv.includes("--watch")) {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });
  await copyStatic();
  const ctx = await esbuild.context({
    ...options,
    plugins: [{ name: "static", setup: (build) => build.onEnd(() => copyStatic()) }],
  });
  await ctx.watch();
  console.log("Lipp Code: watching for changes");
} else {
  await buildExtension();
}
