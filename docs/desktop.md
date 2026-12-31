# Lipp Code in the T3 Code desktop app (experimental)

T3 Code's desktop app can load its interface from a folder you choose
([custom frontends](https://t3.codes/docs/custom-frontends)). A small script makes that
folder on your computer: a copy of the interface already inside your installed app, with Lipp Code
added. The installed app is only read, never changed.

This is experimental and unofficial. Lipp Code is not made by, affiliated with or supported by the
T3 Code team. The release has only Lipp Code's own files and the script. Your copy contains T3's
interface and logos, so keep it on your computer and don't share it.

> **A custom frontend has the app's full access.** Code in that folder can read your
> conversations, reach your connected computers and run commands on them. T3 Code asks once
> and doesn't ask again when the files change. Only continue if you trust this code, and
> don't let anyone else write to the folder.

## Install

Open T3 Code 0.1.16 or newer at least once on macOS or Windows. Download
[install.mjs](https://github.com/lippdev/lipp-code/releases/latest/download/install.mjs).
With Node 20 or newer, open a terminal outside T3 in the download folder.

```sh
node install.mjs
```

Choose **Desktop app** or use `node install.mjs desktop`. The installer performs these steps.

1. Finds T3 Code and makes the folder with your copy, in
   `~/Library/Application Support/t3plus-desktop/` or `%LOCALAPPDATA%\t3plus-desktop\`.
2. Explains the access Lipp Code gets and asks you to type `yes`. Any other answer changes nothing in
   T3 Code, and it shows how to choose the folder yourself.
3. Waits for you to quit T3 Code if it is open, so save unsent text first. It never closes it.
4. Saves the choice in T3 Code's settings and opens the app. Lipp Code has its own page in
   **Settings**.

Stable and Nightly share one choice of interface. If you have both, it asks which one you use;
the other shows the same copy, which may not work well there. On macOS, Stable may be called
`T3 Code (Beta)`.

To bring your settings from the browser extension, use **Export** in its Backup setting and
**Import** in the desktop app's.

## After an update

After updating T3 Code, download the latest installer and run it again. It asks
already approved the folder. If T3 Code is open, its window reloads, so save unsent text first.
Until you run it, the app keeps showing the older interface, which may not work well with the
newer app. The Lipp Code page in Settings tells you when that is the case.

## Undo

Put ` remove` after the command: `node install.mjs remove`. It switches T3 Code back to
its own interface, if it was using Lipp Code, and deletes the folders it made.

**View > Restore Bundled Frontend** in T3 Code also switches back. The app owns that menu, so it
works even when the page is blank. On Windows, tap **Alt** to show it.

| After the command | |
| --- | --- |
| ` desktop` | Only the desktop app, without the question |
| ` help`, ` version` | Words about it. Changes nothing |
| ` browser` | Only your browser ([README](../README.md#browser)) |
| ` remove` | Undo everything, in the browser too |
| ` check` | Say whether a run is needed; writes nothing |
| ` app "<path>"` | Use only this T3 Code: the `.app` on macOS, the install folder on Windows |

## What it changes in T3 Code

One value, `customFrontend`, in `desktop-settings.json` in `~/.t3/userdata/`. This is what
**View > Use Custom Frontend…** saves. Every other setting stays, and the file from before is kept
beside it as `desktop-settings.json.t3plus-backup`. It changes nothing and tells you why if:

- T3 Code already uses another custom frontend
- the file is missing or not in the form T3 Code writes
- `T3CODE_HOME` points somewhere else, so it can't tell which settings the app uses
- it can't tell whether T3 Code is running

T3 Code drops the choice if you use **Restore Bundled Frontend**, or if you go back to a version
older than 0.1.16. If the folder is missing when it starts, it shows its own interface.

## Direct download

The following command downloads and runs the installer directly from the fork.

```sh
node -e "(async()=>{const r=await fetch('https://github.com/lippdev/lipp-code/releases/latest/download/install.mjs');if(r.ok)await import('data:text/javascript;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64'));else throw Error('HTTP '+r.status)})().catch(e=>{console.error('Lipp Code needs Node 20 or newer and an internet connection:',e.message);process.exitCode=1})"
```

## By hand

`lipp-code-desktop-vX.Y.Z.zip` in the [latest release](https://github.com/lippdev/lipp-code/releases/latest)
has the same files. In its folder, `node stamp.mjs` makes the copy and prints its path without
touching T3 Code's settings. Paste the path in **View > Use Custom Frontend…** and choose **Trust
and Use**. `node stamp.mjs --check` and `--remove` work the same way, but choose **Restore Bundled
Frontend** before `--remove`. From a checkout, `npm install` and `npm run build:desktop` write
`dist-desktop/` and `dist-install/install.mjs`.

## What works

| | Desktop app |
| --- | --- |
| OLED, Glass and Dither | Yes |
| Thread groups and project folders | Native T3 controls. Compact layout files are in `presets/`. |
| Usage page panels and charts, with their switches | Yes |
| Codex, Antigravity and Claude charts | Based on available limits. Predicted resets are off in the desktop app. |
| Screenshot mode, Lipp Code Settings, Export and Import | Yes |
| Optional remote feeds | Browser only |
| Tasks and Calendar | No, for the same reason |
| Floating browser preview | Not for tabs on this computer: the app draws those natively, and Lipp Code leaves them alone. Streamed tabs from other computers are untested |
| Settings sync through Chrome | No. Settings stay in the app |

## When something goes wrong

- **"Not laid out as expected"**: T3 Code changed how it packs its interface. Nothing was
  written. Check for a newer Lipp Code.
- **"No T3 Code desktop app found"**: add its location, for example
  ` app "/Applications/T3 Code (Nightly).app"` after the command.
- **"needs Node 20 or newer and an internet connection"**: check `node --version`. `HTTP` and a
  number means GitHub did not deliver the file; try again later.
- **"Could not replace"**: another program is using the folder. Close T3 Code and run it again.
- **The window is blank or broken**: choose **View > Restore Bundled Frontend**.
