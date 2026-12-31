// Packages dist/ as the release ZIP and dist-desktop/ as a second one, and
// publishes both, with the one-command install.mjs, as a GitHub release.
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { INSTALL_COMMAND } from "../src/desktop/command.js";
import { writeZip } from "./zip.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

export async function releaseInfo(cwd = root) {
  const pkg = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));
  const manifest = JSON.parse(await readFile(join(cwd, "manifest.json"), "utf8"));
  const version = pkg.version;
  if (!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version) || version.split(".").some((part) => Number(part) > 65535)) {
    throw new Error("Release version must be a Chrome-compatible major.minor.patch version.");
  }
  if (manifest.version !== version) throw new Error("package.json and manifest.json versions must match.");
  const changelog = await readFile(join(cwd, "CHANGELOG.md"), "utf8");
  const section = changelog.split(/^## /m).find((s) => s.startsWith(`${version} `) || s.startsWith(`${version}\n`) || s.startsWith(`${version}\r\n`));
  if (!section?.includes("\n")) throw new Error(`CHANGELOG.md needs a section for ${version}.`);
  return { version, tag: `v${version}`, changes: section.slice(section.indexOf("\n") + 1).trim() };
}

export function releaseNotes(info) {
  return `${info.changes}

### Install

Download the attached \`install.mjs\` file. With Node 20 or newer, run this command from the download folder.

    ${INSTALL_COMMAND}

Choose the browser extension or T3 Code desktop app. The desktop frontend runs with T3 Code’s permissions. For manual setup, see the [installation guide](https://github.com/lippdev/lipp-code#installation).
`;
}

export async function packageRelease({ cwd = root, info } = {}) {
  info ??= await releaseInfo(cwd);
  for (const args of [["build.mjs"], ["build.mjs", "--desktop"]]) {
    const built = spawnSync(process.execPath, args, { cwd, stdio: "inherit" });
    if (built.status !== 0) throw new Error("Release build failed.");
  }
  const manifest = JSON.parse(await readFile(join(cwd, "dist", "manifest.json"), "utf8"));
  if (manifest.version !== info.version) throw new Error("Built manifest has the wrong version.");
  const directory = join(cwd, "release");
  await mkdir(directory, { recursive: true });
  const name = `lipp-code-${info.tag}.zip`;
  const path = join(directory, name);
  await writeZip(join(cwd, "dist"), `lipp-code-${info.tag}`, path);
  // dither-code's own files and the script only: T3's client is copied on the user's computer.
  const desktopName = `lipp-code-desktop-${info.tag}.zip`;
  const desktop = { name: desktopName, path: join(directory, desktopName) };
  await writeZip(join(cwd, "dist-desktop"), `lipp-code-desktop-${info.tag}`, desktop.path);
  // The same name in every release: the command asks for releases/latest/download/install.mjs.
  const installer = { name: "install.mjs", path: join(directory, "install.mjs"), type: "text/javascript" };
  await copyFile(join(cwd, "dist-install", "install.mjs"), installer.path);
  const notes = releaseNotes(info);
  await writeFile(join(directory, "notes.md"), notes);
  return { name, path, notes, extras: [desktop, installer] };
}

/** A draft is published only after its files are uploaded; reruns resume drafts. */
export async function publishRelease({ cwd = root, repository = process.env.GITHUB_REPOSITORY, token = process.env.GH_TOKEN,
  target = process.env.GITHUB_SHA, fetchImpl = fetch, pack = packageRelease, log = console.log } = {}) {
  const info = await releaseInfo(cwd);
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository ?? "") || !token || !/^[a-f0-9]{40}$/.test(target ?? "")) {
    throw new Error("Publishing needs GITHUB_REPOSITORY, GH_TOKEN, and a full GITHUB_SHA.");
  }
  const request = async (url, options = {}) => {
    const response = await fetchImpl(url, { ...options, headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28", ...options.headers } });
    if (response.status === 404 && options.allowMissing) return null;
    if (!response.ok) throw new Error(`GitHub release request failed (HTTP ${response.status}).`);
    return response.status === 204 ? null : response.json();
  };
  const endpoint = `https://api.github.com/repos/${repository}/releases`;
  let release = await request(`${endpoint}/tags/${info.tag}`, { allowMissing: true });
  if (release && !release.draft) {
    log(`Release ${info.tag} already exists; bump the version for the next release.`);
    return { skipped: true, url: release.html_url };
  }
  if (release && release.target_commitish !== target) throw new Error("An unfinished release targets another commit; review it before retrying.");
  const artifact = await pack({ cwd, info });
  const json = (value) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
  if (!release) {
    release = await request(endpoint, { method: "POST", ...json({ tag_name: info.tag, target_commitish: target, name: `Lipp Code ${info.version}`, body: artifact.notes, draft: true }) });
  }
  if (!Number.isSafeInteger(release.id)) throw new Error("GitHub returned an invalid release ID.");
  for (const { name, path, type = "application/zip" } of [artifact, ...(artifact.extras ?? [])]) {
    for (const asset of release.assets ?? []) {
      if (asset.name === name) await request(`${endpoint}/assets/${asset.id}`, { method: "DELETE" });
    }
    await request(`https://uploads.github.com/repos/${repository}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, {
      method: "POST", headers: { "Content-Type": type }, body: await readFile(path),
    });
  }
  release = await request(`${endpoint}/${release.id}`, { method: "PATCH", ...json({ draft: false, make_latest: "true" }) });
  log(`Released ${info.tag}: ${release.html_url}`);
  return { skipped: false, url: release.html_url };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.includes("--publish")) await publishRelease();
    else {
      const { path, extras } = await packageRelease();
      for (const file of [path, ...extras.map((extra) => extra.path)]) console.log(file);
    }
  } catch (error) {
    // Do not print HTTP responses, headers, feed URLs, or subprocess environments.
    console.error(error.message);
    process.exitCode = 1;
  }
}
