import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const safeEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(systemroot|windir|comspec|path|pathext|userprofile|appdata|localappdata|temp|tmp|homedrive|homepath|username|programfiles(?:\(x86\))?|T3CODE_HOME|HOME|LANG)$/i.test(key)));
export const validId = (s) => typeof s === "string" && /^[a-zA-Z0-9][\w.:-]{0,127}$/.test(s);

// The only command is the public T3 host CLI. User prose goes through stdin, never cmd.exe.
// Even the generated thread title is a slug because Windows installs t3 as a .cmd launcher.
export function cli(args, input = "") {
  if (!args.every((s) => typeof s === "string" && /^[a-zA-Z0-9_.:/-]+$/.test(s))) throw Error("Argumento inválido para a CLI do T3.");
  const windows = process.platform === "win32";
  const command = windows ? join(process.env.SystemRoot, "System32", "cmd.exe") : "t3";
  const launcher = join(process.env.T3CODE_HOME || join(homedir(), ".t3"), "bin", "t3.cmd");
  if (windows && /[%!"\r\n]/.test(launcher)) throw Error("Caminho da CLI incompatível.");
  const argv = windows ? ["/d", "/v:off", "/s", "/c", `""${launcher}" ${args.join(" ")}"`] : args;
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, { cwd: here, env: safeEnv(), windowsVerbatimArguments: windows, windowsHide: true, stdio: "pipe", timeout: args[1] === "list" ? 15000 : 0 });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (s) => { if (out.length < 8_000_000) out += s; });
    child.stderr.resume();
    child.on("error", () => reject(Error("Não foi possível iniciar a CLI do T3.")));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
    child.on("close", (code) => {
      try {
        const data = JSON.parse(out);
        if (code && !data?.threadId) throw Error();
        resolve(data);
      } catch {
        reject(Error("A CLI não confirmou a operação. Confira a conversa no T3 antes de reenviar."));
      }
    });
  });
}

export function t3Adapter(run = cli) {
  const inspect = async (threadId) => {
    if (!validId(threadId)) throw Error("Conversa inválida.");
    const { thread } = await run(["thread", "show", threadId, "--messages", "0", "--json"]);
    if (thread?.threadId !== threadId || !validId(thread.projectId)) throw Error("Projeto da conversa indisponível.");
    return thread;
  };
  const show = async (threadId, projectId) => {
    const thread = await inspect(threadId);
    if (thread.projectId !== projectId) throw Error("A conversa foi movida para outro projeto. Inicie um novo contexto.");
    if (thread.pendingRequestCount || thread.pendingQuestionRequestIds?.length || thread.activeRunId || thread.archived || thread.snoozed ||
        ["running", "queued", "starting", "waiting", "preparing"].includes(thread.status)) {
      throw Error("A conversa está ocupada ou requer atenção. Confira o T3 antes de continuar.");
    }
    return thread;
  };
  return {
    async list(projectId) {
      if (!validId(projectId)) throw Error("Projeto inválido.");
      const rows = await run(["thread", "list", "--project", projectId, "--json"]);
      if (!Array.isArray(rows)) throw Error("Histórico indisponível.");
      return rows.filter(t => t.projectId === projectId && validId(t.threadId)).map(t => ({
        id: t.threadId, title: t.title, settled: Boolean(t.settled), snoozed: Boolean(t.snoozed),
        pinned: Boolean(t.pinned), status: t.status, waiting: Boolean(t.waitingForInput),
        updatedAt: t.updatedAt ?? t.createdAt,
      }));
    },
    async turn({ projectId, bot, threadId, prompt, worktree, structured, wait = true }) {
      if (!validId(projectId)) throw Error("Projeto inválido.");
      const title = bot.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").slice(0, 45);
      const args = threadId ? ["thread", "send", threadId, "-"] : ["thread", "start", projectId, "-", "--title", `Lipp-${title || "Bot"}`];
      if (threadId) await show(threadId, projectId);
      if (!threadId && worktree) args.push("--worktree", "HEAD");
      if (!threadId && bot.provider && bot.model) {
        if (!validId(bot.provider) || !/^[a-zA-Z0-9][\w.:/-]{0,95}$/.test(bot.model)) throw Error("Revise o provedor e o modelo no perfil.");
        args.push("--provider", bot.provider, "--model", bot.model);
      }
      if (structured) args.push("--output-schema", "turn.json");
      if (wait) args.push("--wait");
      const result = await run([...args, "--json"], prompt);
      if (!validId(result.threadId) || (threadId && result.threadId !== threadId)) throw Error("O T3 não confirmou a conversa esperada.");
      return result;
    },
    show, inspect,
  };
}
