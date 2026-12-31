import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const safeEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(systemroot|windir|comspec|path|pathext|userprofile|appdata|localappdata|temp|tmp|homedrive|homepath|username|programfiles(?:\(x86\))?|T3CODE_HOME|HOME|LANG)$/i.test(key)));
export const validId = (s) => typeof s === "string" && /^[a-zA-Z0-9][\w.:-]{0,127}$/.test(s);

// Only list thread metadata. Never pass a user message or a shell command.
function list(projectId) {
  const args = ["thread", "list", "--project", projectId, "--json"];
  const windows = process.platform === "win32";
  const command = windows ? join(process.env.SystemRoot, "System32", "cmd.exe") : "t3";
  const launcher = join(process.env.T3CODE_HOME || join(homedir(), ".t3"), "bin", "t3.cmd");
  if (windows && /[%!"\r\n]/.test(launcher)) throw Error("Caminho da CLI incompatível.");
  const argv = windows ? ["/d", "/v:off", "/s", "/c", `""${launcher}" ${args.join(" ")}"`] : args;
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, { cwd: here, env: safeEnv(), windowsVerbatimArguments: windows, windowsHide: true, stdio: "pipe", timeout: 15000 });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (s) => { if (out.length < 8_000_000) out += s; });
    child.stderr.resume();
    child.on("error", () => reject(Error("Não foi possível iniciar a CLI do T3.")));
    child.stdin.on("error", () => {});
    child.stdin.end();
    child.on("close", (code) => {
      try {
        const data = JSON.parse(out);
        if (code) throw Error();
        resolve(data);
      } catch {
        reject(Error("Histórico indisponível."));
      }
    });
  });
}

export async function listThreads(projectId, run = list) {
  if (!validId(projectId)) throw Error("Projeto inválido.");
  const rows = await run(projectId);
  if (!Array.isArray(rows)) throw Error("Histórico indisponível.");
  return rows.filter(t => t.projectId === projectId && validId(t.threadId)).map(t => ({
    id: t.threadId, title: t.title, settled: Boolean(t.settled), snoozed: Boolean(t.snoozed),
    pinned: Boolean(t.pinned), status: t.status, waiting: Boolean(t.waitingForInput),
    updatedAt: t.updatedAt ?? t.createdAt,
  }));
}
