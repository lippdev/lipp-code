import { historyEndpoint } from "../hosts.js";
import { ASSET_BASE } from "./paths.js";

export async function historyRequest({ refresh = false } = {}) {
  const options = { credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000) };
  const config = await fetch(ASSET_BASE + "lipp-history.json", options);
  const { port, token } = await config.json();
  if (!/^[0-9a-f]{64}$/.test(token)) throw Error("Invalid history token");
  const response = await fetch(historyEndpoint(port), {
    ...options, method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "history", payload: { refresh } }),
  });
  if (!response.ok) throw Error("History unavailable");
  return response.json();
}
