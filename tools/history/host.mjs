import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { listThreads, validId } from "./t3.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
export function writeJson(path, value) {
  const tmp = path + ".next";
  writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  renameSync(tmp, path);
}

// A bounded scan shared between windows, cached in memory for five minutes.
export function createHistory(projects, list = listThreads, now = Date.now) {
  let history;
  return function scanHistory(refresh = false) {
    if (!history || (!history.loading && (refresh || now() - history.at > 300000 || history.total !== projects.length))) {
      const queue = projects.slice();
      const scan = history = { loading: true, total: queue.length, complete: 0, errors: 0, rows: [], at: now() };
      async function worker() {
        while (queue.length) {
          const project = queue.shift();
          try {
            const rows = await list(project.id);
            for (const item of rows) scan.rows.push({ ...item, projectId: project.id, project: project.title });
          } catch { scan.errors++; }
          scan.complete++;
        }
      }
      Promise.all([worker(), worker()]).then(() => {
        scan.at = now();
        scan.loading = false;
      });
    }
    return history;
  };
}

// Keep the existing loopback path and catalog so upgrades can stop older hosts.
export function serveHistory({ projects, environmentId, token, port = 0 }) {
  const history = createHistory(projects);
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
        if (data.length > 1024) return send(413, {});
      }
      const { action, payload } = JSON.parse(data);
      switch (action) {
        case "history": return send(200, { environmentId, ...history(payload?.refresh === true) });
        case "status": return send(200, { projectCount: projects.length });
        case "stop":
          server.close();
          return send(200, { stopped: true });
        default: return send(400, { error: "Ação desconhecida." });
      }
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
  const token = randomBytes(32).toString("hex");
  const server = await serveHistory({ projects, environmentId, token });
  const connection = { port: server.address().port, token };
  writeJson(join(base, "connection.json"), connection);
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await startHost();
