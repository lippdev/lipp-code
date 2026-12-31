import { teamEndpoint } from "../hosts.js";
import { ASSET_BASE } from "./paths.js";

export async function teamRequest(action, payload = {}) {
  const options = { credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(action === "chat" ? 30000 : 6000) };
  let response;
  try {
    const config = await fetch(ASSET_BASE + "lipp-teams.json", options);
    const { port, token } = await config.json();
    if (!/^[0-9a-f]{64}$/.test(token)) throw Error();
    response = await fetch(teamEndpoint(port), {
      ...options, method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload }),
    });
  } catch {
    throw Error("Sem conexão com o serviço local. Abra Iniciar.cmd em %LOCALAPPDATA%\\LippCode\\Teams e tente novamente.");
  }
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "A conexão expirou. Reconecte o serviço local.");
  return data;
}
