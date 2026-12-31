// Runs the real one-line command in each shell this computer has, against a local
// server and an empty home, with the installer bundled as build.mjs does.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { INSTALL_COMMAND, installCommand } from "../src/desktop/command.js";
import { pack } from "../tools/desktop/bundle.mjs";
import { fakePayload } from "./support/fakeT3App.js";

const windows = process.platform === "win32";
const has = (name) => spawnSync(windows ? "where.exe" : "which", [name]).status === 0;
const SHELLS = [
  windows && ["cmd", (command) => [process.env.ComSpec, ["/d", "/s", "/c", `"${command}"`], { windowsVerbatimArguments: true }]],
  windows && ["powershell", (command) => ["powershell.exe", ["-NoProfile", "-EncodedCommand", Buffer.from(`${command}; exit $LASTEXITCODE`, "utf16le").toString("base64")]]],
  has("pwsh") && ["pwsh", (command) => ["pwsh", ["-NoProfile", "-EncodedCommand", Buffer.from(`${command}; exit $LASTEXITCODE`, "utf16le").toString("base64")]]],
  !windows && has("bash") && ["bash", (command) => ["bash", ["-c", command]]],
  has("zsh") && ["zsh", (command) => ["zsh", ["-c", command]]],
].filter(Boolean);

let server;
let base;
let home;
before(async () => {
  home = await mkdtemp(join(tmpdir(), "t3plus-command-"));
  const manifest = Buffer.from(JSON.stringify({ version: "1.2.3", key: "AAAA" }));
  const { outputFiles } = await esbuild.build({
    entryPoints: [fileURLToPath(new URL("../tools/desktop/entry.mjs", import.meta.url))], bundle: true, write: false, platform: "node", format: "esm", target: "node18",
    define: { __T3PLUS_INSTALLER__: "true", __T3PLUS_FILES__: JSON.stringify(pack({ desktop: fakePayload("1.2.3"), browser: new Map([["manifest.json", manifest]]) })) },
  });
  server = createServer((request, response) => {
    if (request.url === "/moved.mjs") { response.writeHead(302, { location: "/install.mjs" }).end(); return; } // as GitHub's latest/download does
    if (request.url === "/install.mjs") { response.end(outputFiles[0].contents); return; }
    if (request.url === "/page.mjs") { response.end("<!doctype html><p>Sign in to this Wi-Fi</p>"); return; }
    response.writeHead(404).end("console.log('an error page ran')");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  await rm(home, { recursive: true, force: true });
});

const run = ([, shell], command) => new Promise((done, fail) => {
  const [file, args, options] = shell(command);
  const { T3CODE_HOME, TERM_PROGRAM, ...env } = process.env;
  const child = spawn(file, args, { ...options, stdio: ["ignore", "pipe", "pipe"], env: { ...env, HOME: home, USERPROFILE: home, LOCALAPPDATA: home, ProgramFiles: home } });
  let text = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => { text += chunk; });
  child.once("error", fail);
  child.once("close", (code) => done({ code, text: text.replace(/#< CLIXML[\s\S]*/, "") }));
});

test("the command has nothing any of the shells would change", () => {
  assert.equal(INSTALL_COMMAND, "node install.mjs");
  assert.match(installCommand(), /^node -e "[^"!$%`\\\n^]+"$/);
  assert.ok(installCommand().includes("https://github.com/lippdev/lipp-code/releases/latest/download/install.mjs"));
});

for (const shell of SHELLS) {
  test(`${shell[0]}: runs the installer through a redirect and passes the word after it`, async () => {
    const { code, text } = await run(shell, `${installCommand(`${base}/moved.mjs`)} remove`);
    assert.match(text, /Nothing to remove/);
    assert.equal(code, 0);
  });

  test(`${shell[0]}: a failed download or a page that is not the installer stops with one line`, async () => {
    for (const [path, reason] of [["missing.mjs", /HTTP 404/], ["page.mjs", /Unexpected token/]]) {
      const { code, text } = await run(shell, installCommand(`${base}/${path}`));
      assert.equal(code, 1);
      assert.match(text, reason);
      assert.match(text, /needs Node 20 or newer/);
      assert.equal(text.trim().split("\n").length, 1, text.slice(0, 500));
    }
  });
}

test("npx: the launcher runs the latest installer, passes the word after it, and stops on a failed download", async () => {
  const source = await readFile(new URL("../tools/npx/cli.mjs", import.meta.url), "utf8");
  const url = installCommand().match(/fetch\('([^']+)'\)/)[1];
  assert.ok(source.includes(`"${url}"`));
  const file = join(home, "cli.mjs");
  const launch = async (path) => {
    await writeFile(file, source.replace(url, `${base}/${path}`));
    return run(["node", () => [process.execPath, [file, "remove"]]]);
  };
  const { text } = await launch("moved.mjs");
  assert.match(text, /Nothing to remove/);
  const failed = await launch("missing.mjs");
  assert.equal(failed.code, 1);
  assert.match(failed.text, /GitHub has no Lipp Code release[\s\S]*install by hand instead: https/);
  assert.doesNotMatch(failed.text, /needs Node/);
  const page = await launch("page.mjs");
  assert.equal(page.code, 1);
  assert.match(page.text, /Sign in to the network first/);
});

test("the documentation has these exact commands", async () => {
  const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
  for (const file of ["README.md", "docs/desktop.md"]) assert.ok((await read(file)).includes(INSTALL_COMMAND), file);
  assert.ok((await read("docs/desktop.md")).includes(installCommand()));
});
