// Updates for an unpacked dither-code. `npx dither-code` replaces the files in the
// extension folder; the browser keeps running the old version until the
// extension reloads. The worker compares the manifest on disk with the
// running one every minute and reloads when the files are newer. Open T3 tabs
// keep the old content script until they reload: hidden tabs reload at once,
// a visible tab shows a notice and reloads when it is next hidden.

const VERSION = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/;

/** True when version a is newer than b; malformed versions are never newer. */
export function isNewerVersion(a, b) {
  const x = VERSION.exec(a ?? ""), y = VERSION.exec(b ?? "");
  if (!x || !y) return false;
  for (let i = 1; i <= 3; i += 1) {
    if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i]);
  }
  return false;
}

/** Reload the extension when its files on disk are a newer version. */
export async function reloadIfFilesChanged({ runtime, fetchImpl = fetch }) {
  let onDisk;
  try {
    const response = await fetchImpl(runtime.getURL("manifest.json"), { cache: "no-store" });
    onDisk = (await response.json())?.version;
  } catch { return false; }
  if (!isNewerVersion(onDisk, runtime.getManifest().version)) return false;
  runtime.reload();
  return true;
}

export const UPDATE_ALARM = "t3plus-files";

/** Worker side: check on start and every minute. */
export function startFileWatch({ runtime, alarms, fetchImpl }) {
  const check = () => reloadIfFilesChanged({ runtime, fetchImpl });
  alarms.create(UPDATE_ALARM, { periodInMinutes: 1 });
  alarms.onAlarm.addListener((alarm) => { if (alarm.name === UPDATE_ALARM) check(); });
  return check();
}

/** Content side: after the extension reloads, this script is orphaned
 * (chrome.runtime.id is gone). Reload the tab when nobody is looking at it. */
export function watchForExtensionReload({ win, doc, runtime, interval = 15000 }) {
  const alive = () => { try { return Boolean(runtime?.id); } catch { return false; } };
  const reload = () => win.location.reload();
  const timer = win.setInterval(() => {
    if (alive()) return;
    win.clearInterval(timer);
    if (doc.visibilityState === "hidden") return reload();
    doc.addEventListener("visibilitychange", () => { if (doc.visibilityState === "hidden") reload(); });
    showReloadNotice({ doc, reload });
  }, interval);
  return () => win.clearInterval(timer);
}

function showReloadNotice({ doc, reload }) {
  if (!doc.body || doc.querySelector("[data-t3plus-update-notice]")) return;
  const notice = doc.createElement("div");
  notice.setAttribute("data-t3plus-update-notice", "");
  notice.setAttribute("role", "status");
  notice.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483646;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 14px;border-radius:999px;border:1px solid var(--border,#8884);background:var(--popover,var(--background,#fff));color:var(--foreground,#171717);font:13px/1.4 system-ui,-apple-system,sans-serif;box-shadow:0 6px 24px #0003";
  const text = doc.createElement("span");
  text.textContent = "Lipp Code was updated. Reload to use the new version.";
  const button = doc.createElement("button");
  button.type = "button";
  button.textContent = "Reload";
  button.style.cssText = "font:inherit;font-weight:600;padding:3px 10px;border-radius:999px;border:0;background:var(--foreground,#171717);color:var(--background,#fff);cursor:pointer";
  button.addEventListener("click", reload);
  notice.append(text, button);
  doc.body.append(notice);
}
