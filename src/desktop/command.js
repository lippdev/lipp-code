/**
 * The command that installs, updates and (with " remove" after it) removes dither-code in a
 * browser or T3's desktop app: the `dither-code` package on npm, from tools/npx/.
 */
export const INSTALL_COMMAND = "npx dither-code";

// The same without npx: installs, updates and (with " remove" after it) removes
// dither-code in T3's desktop app. It runs unchanged in zsh, bash, PowerShell and cmd, so
// it has no ! $ % ` or inner double quote. test/install.test.js runs it.
const INSTALLER = "https://github.com/alextyhwang/dither-code/releases/latest/download/install.mjs";

export const installCommand = (url = INSTALLER) => `node -e "(async()=>{const r=await fetch('${url}');if(r.ok)await import('data:text/javascript;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64'));else throw Error('HTTP '+r.status)})().catch(e=>{console.error('dither-code needs Node 20 or newer and an internet connection:',e.message);process.exitCode=1})"`;

export const REBUILD_COMMAND = "npm run build:desktop && node dist-desktop/stamp.mjs";
