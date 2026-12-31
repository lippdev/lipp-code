# Lipp Code

Lipp Code is an unofficial T3 Code desktop frontend and Chromium extension based on [dither-code](https://github.com/alextyhwang/dither-code).

## Appearance and usage

Choose **Settings → Lipp Code** to switch between **OLED**, **Glass** and **Dither**. Dither keeps its static pixel rain at the edges of the conversation.

- **Codex** follows the selected account. During a refresh it can reuse the last valid reading for the same environment and account. If a chart is unavailable, T3 can still show its own limits.
- **Antigravity** uses the selected model family when reporting quotas. **Usage → Limits** supplies historical data.
- **Groups, folders and conversations** stay under T3’s control. Rename a chat freely. Old bot markers remain ordinary text. Remove the marker in T3 if you want a shorter title. Existing groups and chats are preserved.

## Compact sidebar

The optional [layout](presets/compact-sidebar.json) and [theme CSS](presets/compact-sidebar.css) reproduce the compact cards used with this fork. Installation leaves your existing T3 layout and theme in place.

| Conversation | First line | Second line |
| --- | --- | --- |
| Inside a group | Title and native activity indicator | None |
| Outside a group | Title and time or status | Project icon, project name and provider logo |

To apply it from a checkout in T3 Code, give your agent this instruction.

> Read the current T3 theme with t3_theme_read. Use the sidebarRowLayout from presets/compact-sidebar.json. Merge presets/compact-sidebar.css once into the current theme CSS, preserving colors, fonts and other rules. Apply the layout and theme with t3_theme_set.

The layout applies to T3 clients that receive it. The CSS targets the desktop and web sidebar. T3’s mobile list uses the layout alone. To undo, restore your previous layout in T3 and remove the compact rules from the theme.

## Installation

With Node 20 or newer, download **install.mjs** from the [Lipp Code releases](https://github.com/lippdev/lipp-code/releases). In the download folder, run

```sh
node install.mjs
```

Choose **Desktop app** or **Browser**. Download a fresh installer for updates. Use `node install.mjs remove` to uninstall. The upstream npm package installs the original project.

A custom frontend runs with T3 Code’s permissions, including access to conversations and commands on connected computers. Review the [desktop guide](docs/desktop.md) before installation. To return to the built-in interface, choose **View → Restore Bundled Frontend**.

## Building from source

```sh
npm ci
npm run verify
npm run build:desktop
node dist-desktop/stamp.mjs
```

For desktop, select the printed folder in **View → Use Custom Frontend**. Rebuild after updating T3 Code. For Chromium, load `dist/` as an unpacked extension. The desktop build copies the T3 client locally and packages only Lipp Code files.

## Privacy

Account readings and usage history stay in local storage. Optional feeds and task services are unconfigured by default. See [setup](docs/setup.md). In the browser extension, predicted resets can contact public trackers when a chart is visible. Disable this under **Settings → Lipp Code → More options → Predicted resets**.

## License and attribution

[PolyForm Noncommercial 1.0.0](LICENSE)

Required Notice: Copyright 2026 Alex Wang (https://github.com/alextyhwang/dither-code)
