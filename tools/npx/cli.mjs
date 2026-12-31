#!/usr/bin/env node
// Downloads the installer from the latest Lipp Code release and runs it. It holds no
// other code, so a copy that npx kept from last time still installs the newest Lipp Code.
const INSTALLER = "https://github.com/lippdev/lipp-code/releases/latest/download/install.mjs";
const BY_HAND = "https://github.com/lippdev/lipp-code/releases/latest";
/** A slow line gets this long; a dead one should not look like a frozen terminal. */
const LIMIT_MS = 90000;

const { stdout, env, versions } = process;
// A small dither bar while the download runs, only in a color terminal.
const show = stdout.isTTY && !env.NO_COLOR && !env.CI && env.TERM !== "dumb";
const bar = () => stdout.write(`\r  \u001b[38;5;75m${Array.from({ length: 10 }, (_, i) => " ░▒▓█"[Math.round(2 + 2 * Math.sin(performance.now() / 110 - i * 0.75))]).join("")}\u001b[0m  Lipp Code`);
let timer = null;
const clear = () => { clearInterval(timer); if (show) stdout.write("\r\u001b[K"); };

/** An error whose message is written for the person at the terminal. */
class Stop extends Error {}

async function download() {
  const response = await fetch(INSTALLER, { signal: AbortSignal.timeout(LIMIT_MS) });
  if (response.status === 404) throw new Stop("GitHub has no Lipp Code release to download right now. Try again in a few minutes.");
  if (response.status === 403 || response.status === 429) throw new Stop(`GitHub is limiting downloads from your network (HTTP ${response.status}). Try again later.`);
  if (!response.ok) throw new Error(`GitHub answered HTTP ${response.status}`);
  const code = Buffer.from(await response.arrayBuffer());
  // A hotel or office network can answer with its own sign-in page.
  if (/^\s*</.test(code.subarray(0, 200).toString("utf8"))) throw new Stop("Your network answered with a web page instead of the installer. Sign in to the network first, then run this again.");
  return code.toString("base64");
}

/** What went wrong, in words. */
function reason(error) {
  if (error instanceof Stop) return error.message;
  if (error.name === "TimeoutError") return "The download took too long, so it was stopped. Check your connection and run this again.";
  const code = error.cause?.code ?? error.code ?? "";
  if (/CERT|SSL|TLS|SELF_SIGNED/.test(code)) return `Your network's security certificate was not accepted (${code}). Office networks can cause this.`;
  const proxy = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy;
  return `Could not download the installer from GitHub (${code || error.message}). Check your connection and run this again.${proxy ? "\nYou use a proxy, which Node ignores unless NODE_USE_ENV_PROXY=1 is set (Node 22.21 or newer)." : ""}`;
}

try {
  if (Number(versions.node.split(".")[0]) < 20) throw new Stop(`Lipp Code needs Node 20 or newer. This is Node ${versions.node}. Get a newer one from https://nodejs.org.`);
  if (show) { bar(); timer = setInterval(bar, 50); }
  let code;
  try {
    code = await download();
  } catch (error) {
    if (error instanceof Stop || error.name === "TimeoutError") throw error;
    code = await download(); // a dropped connection often works the second time
  }
  clear();
  process.argv.splice(1, 1); // the installer reads its words right after node, as from `node -e`
  await import(`data:text/javascript;base64,${code}`);
} catch (error) {
  clear();
  console.error(`${reason(error)}${/^Lipp Code needs Node/.test(error.message) ? "" : `\nTo install by hand instead: ${BY_HAND}`}`);
  process.exitCode = 1;
}
