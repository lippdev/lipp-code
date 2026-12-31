import assert from "node:assert/strict";
import { watch } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { CLIENT, PAGE, fakeApp, sha256 } from "./support/fakeT3App.js";
import { MARKER, addTags, main } from "../tools/desktop/stamp.mjs";

/** A computer with fake T3 Code apps and Lipp Code's built files. */
async function computer(platform) {
  const root = await mkdtemp(join(tmpdir(), "t3plus-stamp-"));
  const mac = platform === "darwin";
  const places = [join(root, mac ? "Applications" : "Programs")];
  const data = mac ? join(root, "home", "Library", "Application Support", "t3plus-desktop") : join(root, "local", "t3plus-desktop");
  const payloadFolder = join(root, "payload");
  const log = [];

  const install = (name, version, options) => fakeApp({ platform, place: places[0], name, version, ...options });
  const pack = async (version, files = { "content.js": "void 0;", "content.css": "b{}", "assets/a.svg": "<svg/>" }) => {
    await rm(payloadFolder, { recursive: true, force: true });
    for (const [name, text] of Object.entries(files)) {
      await mkdir(dirname(join(payloadFolder, name)), { recursive: true });
      await writeFile(join(payloadFolder, name), text);
    }
    await writeFile(join(payloadFolder, "files.json"), JSON.stringify({ name: "t3plus", version, files: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, sha256(text)])) }));
  };
  await pack("1.0.0");
  return {
    root, data, places, payloadFolder, log, install, pack,
    run: (...args) => { log.length = 0; return main(args, { platform, home: join(root, "home"), env: { LOCALAPPDATA: join(root, "local") }, places, payloadFolder, log: (line) => log.push(line) }); },
    said: () => log.join("\n"),
    made: () => readdir(data).catch(() => []),
    clean: () => rm(root, { recursive: true, force: true, maxRetries: 5 }),
  };
}

/** Every file under a folder with its content. */
async function snapshot(folder) {
  const out = {};
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) out[join(entry.parentPath, entry.name)] = await readFile(join(entry.parentPath, entry.name), "utf8");
  }
  return out;
}

async function on(platform, work) {
  const pc = await computer(platform);
  try { await work(pc); } finally { await pc.clean(); }
}

for (const [platform, name, folder] of [["darwin", "T3 Code (Beta)", "t3-code-beta"], ["win32", "T3 Code (Nightly)", "t3-code-nightly"]]) {
  test(`${platform}: check writes nothing, a run makes the copy, remove deletes it`, () => on(platform, async (pc) => {
    const app = await pc.install(name, "0.1.18");
    const before = await snapshot(app);
    assert.equal(await pc.run("--check"), 2);
    assert.deepEqual(await pc.made(), []);

    assert.equal(await pc.run(), 0);
    assert.deepEqual(await pc.made(), [folder]);
    const at = join(pc.data, folder);
    assert.ok(pc.said().includes(at) && pc.said().includes("Restore Bundled Frontend"));
    for (const [file, text] of Object.entries(CLIENT)) if (file !== "index.html") assert.equal(await readFile(join(at, file), "utf8"), text);
    assert.equal(await readFile(join(at, "index.html"), "utf8"), addTags(PAGE));
    assert.equal(await readFile(join(at, "t3plus", "assets", "a.svg"), "utf8"), "<svg/>");
    assert.deepEqual(await snapshot(app), before, "the installed app is only read");

    assert.equal(await pc.run("--check"), 0);
    assert.equal(await pc.run(), 0);
    assert.match(pc.said(), /Already current/);
    assert.equal(await pc.run("--remove"), 0);
    assert.deepEqual(await pc.made(), []);
    assert.deepEqual(await snapshot(app), before);
  }));

  test(`${platform}: a T3 or Lipp Code update refreshes the same folder, also while it is being watched`, () => on(platform, async (pc) => {
    await pc.install(name, "0.1.18");
    await pc.run();
    const at = join(pc.data, folder);
    const watcher = watch(at, { recursive: true }, () => {}); // T3 watches the folder it loaded
    watcher.on("error", () => {});
    try {
      await pc.install(name, "0.1.19", { client: { ...CLIENT, "assets/app.js": "newer()", "assets/more.js": "x" } });
      assert.equal(await pc.run("--check"), 2);
      assert.match(pc.said(), /made from T3 Code 0\.1\.18/);
      assert.equal(await pc.run(), 0);
      assert.equal(await readFile(join(at, "assets/app.js"), "utf8"), "newer()");
      await pc.pack("1.0.1", { "content.js": "void 1;", "content.css": "c{}" });
      assert.equal(await pc.run("--check"), 2);
      assert.equal(await pc.run(), 0);
    } finally { watcher.close(); }
    assert.equal(await readFile(join(at, "t3plus/content.js"), "utf8"), "void 1;");
    assert.equal(JSON.parse(await readFile(join(at, MARKER), "utf8")).t3plusVersion, "1.0.1");
    await assert.rejects(readFile(join(at, "t3plus/assets/a.svg")), "files of the old version are gone");
    assert.deepEqual(await pc.made(), [folder]);
  }));

  test(`${platform}: an app that is not as expected is refused and nothing is written`, () => on(platform, async (pc) => {
    const client = (tree) => tree.files.apps.files.server.files.dist.files.client;
    const cases = [
      [{ info: { name: "other" } }, /another app/],
      [{ client: { "index.html": PAGE } }, /no index\.html or assets/],
      [{ client: { ...CLIENT, "index.html": "<html><head></head></html>" } }, /page has changed/],
      [{ client: { ...CLIENT, "t3plus/content.js": "x" } }, /already has Lipp Code/],
      [{ edit: (tree) => { client(tree).files[".."] = { size: 1, offset: "0" }; } }, /unsafe file name/],
      [{ edit: (tree) => { client(tree).files["a\\b"] = { size: 1, offset: "0" }; } }, /unsafe file name/],
      [{ edit: (tree) => { client(tree).files.away = { link: "../../x" }; } }, /has a link/],
      [{ edit: (tree) => { client(tree).files.assets.files["app.js"].integrity.hash = "0".repeat(64); } }, /does not match its checksum/, 2],
      [{ edit: (tree) => { client(tree).files.assets.files["app.js"].offset = "99999999"; } }, /no valid position/, 2],
    ];
    for (const [options, reason, checkCode = 1] of cases) {
      await pc.install(name, "0.1.18", options);
      assert.equal(await pc.run("--check"), checkCode, String(reason));
      assert.equal(await pc.run(), 1, String(reason));
      assert.match(pc.said(), reason);
      assert.deepEqual(await pc.made(), [], String(reason));
    }
    await pc.install(name, "0.1.15");
    assert.equal(await pc.run(), 1);
    assert.match(pc.said(), /Update it to 0\.1\.16/);
  }));

  test(`${platform}: damaged Lipp Code files write no folder and keep a working one`, () => on(platform, async (pc) => {
    await pc.install(name, "0.1.18");
    const damage = [
      () => writeFile(join(pc.payloadFolder, "content.js"), "changed()"),
      () => rm(join(pc.payloadFolder, "content.css")),
      () => pc.pack("1.0.2", { "content.js": "function (", "content.css": "" }),
      () => pc.pack("1.0.2", { "content.js": "void 0;" }),
      () => writeFile(join(pc.payloadFolder, "files.json"), "{"),
    ];
    for (const break_ of damage) {
      await pc.pack("1.0.2");
      await break_();
      assert.equal(await pc.run(), 1);
      assert.match(pc.said(), /files are damaged/);
      assert.deepEqual(await pc.made(), []);
    }
    await pc.pack("1.0.0");
    await pc.run();
    const before = await snapshot(pc.data);
    await pc.pack("1.0.2");
    await writeFile(join(pc.payloadFolder, "content.js"), "changed()");
    assert.equal(await pc.run("--force"), 1);
    assert.deepEqual(await snapshot(pc.data), before);
  }));

  test(`${platform}: a folder it did not make is never replaced or removed`, () => on(platform, async (pc) => {
    await pc.install(name, "0.1.18");
    const mine = join(pc.data, folder, "notes.txt");
    await mkdir(dirname(mine), { recursive: true });
    await writeFile(mine, "keep");
    assert.equal(await pc.run(), 1);
    assert.match(pc.said(), /was not made by this script/);
    assert.equal(await pc.run("--remove"), 0);
    assert.equal(await readFile(mine, "utf8"), "keep");
  }));

  test(`${platform}: an interrupted swap is recovered`, () => on(platform, async (pc) => {
    await pc.install(name, "0.1.18");
    await pc.run();
    const { rename } = await import("node:fs/promises");
    await rename(join(pc.data, folder), join(pc.data, `${folder}.old`));
    assert.equal(await pc.run(), 0);
    assert.deepEqual(await pc.made(), [folder]);
  }));
}

test("macOS: Stable and Nightly each get a folder; one broken app does not stop the other; --app picks one", () => on("darwin", async (pc) => {
  await pc.install("T3 Code (Beta)", "0.1.18");
  const nightly = await pc.install("T3 Code (Nightly)", "0.1.19-nightly.20261226.6820");
  await pc.install("T3 Code Helper", "0.1.18"); // another app with a similar name
  assert.equal(await pc.run("--app", nightly), 0);
  assert.deepEqual(await pc.made(), ["t3-code-nightly"]);
  await pc.install("T3 Code (Nightly)", "0.1.20", { info: { name: "other" } });
  assert.equal(await pc.run(), 1);
  assert.deepEqual((await pc.made()).sort(), ["t3-code-beta", "t3-code-nightly"]);
  assert.equal(await pc.run("--remove", "--app", nightly), 0);
  assert.deepEqual(await pc.made(), ["t3-code-beta"]);
}));

test("no app, a wrong --app, bad options and other systems are explained", () => on("darwin", async (pc) => {
  assert.equal(await pc.run(), 1);
  assert.match(pc.said(), /No T3 Code app found/);
  assert.equal(await pc.run("--app", pc.root), 1);
  assert.match(pc.said(), /is not a T3 Code app/);
  assert.equal(await pc.run("--nope"), 1);
  assert.equal(await pc.run("--check", "--remove"), 1);
  const log = [];
  assert.equal(await main([], { platform: "linux", home: pc.root, env: {}, log: (line) => log.push(line) }), 1);
  assert.match(log.join(), /macOS and Windows/);
}));

test("Lipp Code loads right after the charset, before T3's own styles and scripts", () => {
  const html = addTags(PAGE);
  const order = ["charset", "/t3plus/content.css", "/t3plus/content.js", "/assets/app.css", "/assets/app.js"].map((part) => html.indexOf(part));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(order.every((at) => at >= 0));
  assert.throws(() => addTags(html), /already loads Lipp Code/);
});
