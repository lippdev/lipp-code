# Lipp Code

Lipp Code is an unofficial T3 Code desktop frontend and Chromium extension based on [dither-code](https://github.com/alextyhwang/dither-code).

## Appearance and usage

Choose **Settings → Lipp Code** to switch between **OLED**, **Glass** and **Dither**. Dither keeps its static pixel rain at the edges of the conversation.

- **Codex** follows the selected account. During a refresh it can reuse the last valid reading for the same environment and account. If a chart is unavailable, T3 can still show its own limits.
- **Antigravity** uses the selected model family when reporting quotas. **Usage → Limits** supplies historical data.
- **Groups, folders and conversations** stay under T3’s control. Rename a chat freely. Old bot markers remain ordinary text. Remove the marker in T3 if you want a shorter title. Existing groups and chats are preserved.

## Group captains

In the native T3 sidebar, right-click a conversation inside a group and choose **Definir como capitão**. Each group has one main conversation. The group and the chat keep their names. The new controls are in Portuguese.

Use the grid or list button beside Search to switch views. Lipp Code opens **Capitães** when you have a captain and remembers an explicit choice on this device. The grid shows one portrait per assigned group, with the native thread list below. **Original** keeps the small portrait in the group header. Both views share the same profiles.

The **Capitães** sidebar separates requests for your attention from ongoing work. Search temporarily hides the grid.

- **Precisa de você** shows approvals, questions, failures, usage limits and deliveries marked **Em revisão**. Click a request to open its conversation in T3.
- **Em atividade** shows running and waiting conversations. Both lists use the open threads T3 has loaded and exclude settled and snoozed chats.
- **Entregas** tracks milestones across **Jogo**, **Open source** and **Produto**. Use **Nova entrega** or right-click an open chat in a group and select **Acompanhar entrega**. Give it a project and title, optionally link a conversation and add acceptance criteria. Filter by area and project, click a title to edit it, or change the stage directly. Completed items remain under **Concluídas** and can be reopened.

Delivery stages are manual. Records and thread links stay on this device, outside appearance backups. Changing or deleting a delivery leaves T3 chats and repositories untouched.

Hover over any of the 24 grid portraits to see a short gesture. The mug lets off steam and the octopus waves its tentacles. The animation plays once, stops when you move away and plays again when you return. The status dot still shows the group's activity. Use the sliders beside **Capitães** and uncheck **Animar capitães** to disable gestures on this device. Portraits stay still on touch screens, with reduced motion enabled and in the **Original** view.

| Action | Result |
| --- | --- |
| Click **+** beside **Capitães** | Choose the main chat of a group without a captain |
| Click the count on a portrait | Browse the group's loaded conversations |
| Right-click a grid portrait | Edit the short display name, portrait and profile |
| Click the group name or pixel portrait | Open the main conversation, even when collapsed |
| Click the arrow or press Space on the group | Toggle the native list |
| Alt + click the group, or Alt + Enter | Open the captain panel |
| Shift + right-click | Go straight to T3’s original menu |
| Settings → Lipp Code → Capitães → Gerenciar | Find saved captains and remove stale links |

**Conversas** lists the members T3 has loaded across sections. Expand the group and load more settled chats when needed. The portrait dot indicates work in progress, a pending decision or a failure. **Perfil** sets a portrait, color, mission and notes. These stay on this device outside appearance backups. Screenshot mode hides the controls.

### Briefing the agent

Choose **Ativar capitão**, review the message, then **Copiar e abrir chat**. Paste and send it in the main chat to brief the agent and request an initial summary. The agent needs T3's thread tools. You can then speak directly to it. Send an updated briefing when you change the profile or reset the agent’s context.

**Comandos** prepares requests for a summary, delegation, another captain, or a T3 schedule. Check the destination before sending. The frontend does not submit messages, read conversation transcripts, run a background service or call private T3 APIs. Only the agent can perform the requested actions after you send the message. The briefing puts your mission and notes on the clipboard and in the chat when sent. Leave out secrets.

Scheduled runs can consume tokens. Routines use a snapshot of the profile at creation. Before replacing or removing a captain, pause its routines in T3 or send the **Pausar rotinas** command and verify the result. Removing a local profile leaves T3 schedules and chat history intact.

The grid and main agent concept come from [Captains](https://github.com/SoulSniper-V2/captains). The 24 [pixel portraits](https://github.com/SoulSniper-V2/captains/blob/01b29eeee8ef6f0ebcb19639b22ea4cc70e5f412/src/captains/sprites.ts) are distributed under the [MIT license](assets/Captains-LICENSE.txt). This implementation uses existing T3 group IDs and requires no separate frontend.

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
