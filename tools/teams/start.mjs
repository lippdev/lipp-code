import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as pause } from "node:timers/promises";
import { startHost, writeJson } from "./host.mjs";

if (process.platform !== "win32") throw Error("O instalador local da equipe requer T3 Desktop no Windows.");
const src = dirname(fileURLToPath(import.meta.url));
const home = join(process.env.LOCALAPPDATA, "LippCode", "Teams");
const frontend = join(process.env.LOCALAPPDATA, "t3plus-desktop", "t3-code-beta");
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const connectionFile = join(home, "connection.json");
const projectFile = join(home, "catalog.json");
const call = async (action) => {
  if (!existsSync(connectionFile)) return null;
  const { port, token } = read(connectionFile);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const res = await fetch(`http://127.0.0.1:${port}/team`, {
    method: "POST", signal: AbortSignal.timeout(2500), redirect: "error",
    headers: { "Content-Type": "application/json", Origin: "t3code://app", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action }),
  }).catch(() => null);
  if (!res) return null;
  if (res.status === 409) throw Error((await res.json()).error);
  return res.ok ? res.json() : null;
};

async function main() {
  const install = src !== home;
  const stop = process.argv.includes("--stop");
  if (stop || install) {
    await call("stop");
    if (stop) return console.log("Serviço de equipe parado.");
  }
  if (read(join(frontend, "t3plus-desktop.json")).madeBy !== "t3plus tools/desktop/stamp.mjs") throw Error("Reinstale primeiro o frontend do Lipp Code.");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const index = process.argv.indexOf("--catalog");
  if (index !== -1) writeJson(projectFile, read(resolve(process.argv[index + 1])));
  if (!existsSync(projectFile)) throw Error("Informe --catalog com o JSON dos projetos deste ambiente.");
  if (install) {
    for (const name of ["start.mjs", "host.mjs", "mission.mjs", "t3.mjs", "turn.json"]) copyFileSync(join(src, name), join(home, name));
    for (const [name, flag] of [["Iniciar", ""], ["Parar", "--stop"]]) {
      writeFileSync(join(home, name + ".cmd"), `@echo off\r\n"${process.execPath}" "%~dp0start.mjs" ${flag}\r\nif errorlevel 1 pause\r\n`);
    }
  }
  if (process.argv.includes("--install-only")) return;
  let state = await call("status");
  if (!state && process.argv.includes("--foreground")) {
    await startHost(home);
    state = await call("status");
  }
  if (!state) {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
      /^(systemroot|windir|comspec|path|pathext|userprofile|appdata|localappdata|temp|tmp|homedrive|homepath|username|programfiles(?:\(x86\))?)$/i.test(key)));
    const child = spawn(process.execPath, [join(home, "host.mjs")], { cwd: home, env, detached: true, windowsHide: true, stdio: "ignore" });
    child.unref();
    for (let i = 0; i < 30 && !state; i++) {
      await pause(100);
      state = await call("status");
    }
  }
  if (!state) throw Error("Não foi possível iniciar o serviço da equipe. Confira catalog.json e a instalação do Node.");
  writeJson(join(frontend, "t3plus", "lipp-teams.json"), read(connectionFile));
  console.log(`Equipe conectada. ${state.projects.length} projetos disponíveis localmente.`);
}
await main();
