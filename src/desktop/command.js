// Run the installer downloaded from the Lipp Code release.
export const INSTALL_COMMAND = "node install.mjs";

// Equivalent download command for a shell with Node installed.
const INSTALLER = "https://github.com/lippdev/lipp-code/releases/latest/download/install.mjs";

export const installCommand = (url = INSTALLER) => `node -e "(async()=>{const r=await fetch('${url}');if(r.ok)await import('data:text/javascript;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64'));else throw Error('HTTP '+r.status)})().catch(e=>{console.error('Lipp Code needs Node 20 or newer and an internet connection:',e.message);process.exitCode=1})"`;

export const REBUILD_COMMAND = "npm run build:desktop && node dist-desktop/stamp.mjs";
