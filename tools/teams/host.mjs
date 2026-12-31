import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createMissionDesk } from "./mission.mjs";
import { t3Adapter, validId } from "./t3.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
export function writeJson(path, value) {
  const tmp = path + ".next";
  writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  renameSync(tmp, path);
}

export function serveTeams({ desk, environmentId, token, port = 0 }) {
  const secret = Buffer.from(`Bearer ${token}`);
  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      res.end(JSON.stringify(body));
    };
    if (req.headers.host !== `127.0.0.1:${server.address().port}` || req.url !== "/team" ||
      !["t3code://app", "t3code-dev://app"].includes(origin)) return send(403, {});
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
      res.setHeader("Access-Control-Allow-Private-Network", "true");
      return send(204, {});
    }
    const auth = Buffer.from(req.headers.authorization ?? "");
    if (req.method !== "POST" || auth.length !== secret.length || !timingSafeEqual(auth, secret) ||
        req.headers["content-type"] !== "application/json") return send(403, {});
    try {
      let data = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        data += chunk;
        if (data.length > 512000) return send(413, { error: "Reduza o tamanho das instruções." });
      }
      const { action, payload } = JSON.parse(data);
      switch (action) {
        case "history": return send(200, { environmentId, ...desk.history(payload?.refresh === true) });
        case "chat": return send(200, { environmentId, threadId: await desk.chat(payload) });
        case "projects": return send(200, { environmentId, projects: desk.snapshot().projects });
        case "links": return send(200, { environmentId, sessions: desk.snapshot().sessions });
        case "status":
          if (payload?.ifRevision && payload.ifRevision === desk.revision) return send(200, { unchanged: true });
          break;
        case "register":
          if (payload.environmentId !== environmentId) return send(400, { error: "Abra uma conversa no ambiente local." });
          await desk.register(payload);
          break;
        case "launch": desk.enqueue(payload); break;
        case "cancel": desk.cancel(payload.id); break;
        case "remember": desk.remember(payload); break;
        case "reset": desk.reset(payload); break;
        case "stop":
          if (desk.snapshot().jobs.some((j) => ["queued", "running", "stopping"].includes(j.status))) {
            return send(409, { error: "Aguarde as missões em andamento antes de parar o serviço." });
          }
          server.close();
          return send(200, { stopped: true });
        default: return send(400, { error: "Ação desconhecida." });
      }
      send(200, { environmentId, ...desk.snapshot() });
    } catch (error) {
      send(400, { error: error.message.slice(0, 400) });
    }
  });
  server.requestTimeout = 15000;
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

export async function startHost(base = here) {
  const { projects, environmentId } = read(join(base, "catalog.json"));
  if (!validId(environmentId) || !Array.isArray(projects) || projects.some((p) => !validId(p.id) || typeof p.title !== "string")) {
    throw Error("Catálogo de projetos inválido.");
  }
  const path = join(base, "history.json");
  const restored = existsSync(path) ? read(path) : {};
  const token = randomBytes(32).toString("hex");
  const desk = createMissionDesk({
    projects, restored, adapter: t3Adapter(), save: (state) => writeJson(path, state),
    saveProjects: (next) => writeJson(join(base, "catalog.json"), { environmentId, projects: next }),
  });
  const server = await serveTeams({ desk, environmentId, token });
  const connection = { port: server.address().port, token };
  writeJson(join(base, "connection.json"), connection);
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await startHost();
