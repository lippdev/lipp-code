# Lipp Code

Custom T3 Code frontend based on [dither-code](https://github.com/alextyhwang/dither-code).
Choose **OLED**, **Glass** or **Dither** under **Settings → Lipp Code**.
Dither uses static pixel rain along the outer edges and keeps the reading area clear.
The Codex widget follows the selected account. Open **Usage → Limits** to refresh its history.

## Activity sidebar

The top row switches between pending work, **Atividade**, **Mapa** and the
native **Boring Sidebar** (folder icon). The last two buttons open the team
directory and create a bot. Your view and collapsed groups are saved locally.

**Atividade** brings together open, empty, settled and bot chats plus drafts.
Search by title, project or bot, or narrow the list with **Guardadas** and **Bots**.
**Mapa** groups conversations around their projects. Pick a project to zoom in
or select a chat to open it. Dotted lines connect chats linked to the same bot.

Desktop loads history from registered projects through the local team service.
Use the refresh icon to reload the catalog. Without the service, only threads
loaded by T3 are available. Project filters still apply. Screenshot mode restores
the native list.

Click a bot avatar to open its linked conversation. For a new bot, choose a project
and send the first message to create and link a T3 thread through the desktop
service. Enter sends, Shift+Enter adds a line. Use **Bots** to edit the profile.

## Project filters

Open **Projetos** below the toolbar in the sidebar. **Últimos 3 dias** and **Últimos 7 dias**
show whole projects with recent thread activity over the past 72 or 168 hours.
In T3 Desktop the filter also reads threads in collapsed Boring Sidebar folders.
Opening a thread alone does not count as work. Projects with no activity timestamp
are excluded from the two time filters.

Use **Novo preset** to name a selection, search for projects and check several at
once. A project can belong to more than one preset. The pencil edits a preset
and **×** clears the filter without deleting anything. Presets and the active
selection are stored locally and included in manual backups. The filter only
narrows what T3 lists, so select all projects in T3 first.

## Bots and reporting lines

Open **Bots** using the organization chart icon or **Settings → Lipp Code → Bots → Gerenciar bots**.
Use **Criar Chief of Staff** for a coordinator with editable instructions, or **+ Criar bot**
for a blank profile. Select someone in the chart and choose **Adicionar subordinado**
to start a direct report. Change **Responde a** to move a branch. Removing a bot
promotes its direct reports one level and preserves T3 conversations and tasks.

Link a top-level conversation from the sidebar or use **Vincular conversa atual**.
Linked profiles can show their own local name and face without renaming a T3 thread.
The old title markers still work. Select a marked conversation under **Bots das conversas**
to add it to the chart. Screenshot mode hides the directory.

**Copiar e iniciar conversa** opens T3's new-thread flow with the briefing on your
clipboard. Select the model in T3, paste the briefing and send it. For an existing
conversation use **Copiar e abrir conversa**. The briefing includes the bot's manager
and direct reports. Reporting lines do not grant permissions or trigger delegation.
To request a recurring task, choose a frequency, save and use **Copiar pedido de
agendamento**. Review and send the request in T3. Profile changes do not create,
edit or cancel scheduled tasks. Manage existing schedules in T3.

Profiles stay in local storage and are included in manual settings exports, including
instructions and thread references. They are excluded from Chrome Sync.

## Multi-project missions on Windows

The [local team companion](docs/team-missions.md) runs explicit missions using the
[public T3 host CLI](https://t3.codes/docs/outside-agents). In **Bots → Projetos**
assign each bot its projects, responsibilities and messaging permissions.
In **Missões** choose a lead, one or more projects and a turn budget.
**Atividade** shows handoffs, answers, blocked turns and conversation links.
**Memória** keeps shared project notes and personal context separate.

The desktop companion listens on loopback and uses a different credential on every launch.
Only install it on a machine you trust. Mission prompts and project notes go to the
chosen agent provider. T3 controls command and file access. The browser extension
keeps the manual workflow.

## Install or refresh the desktop frontend

From this checkout with Node 20 or later, run each command in order.

```sh
npm ci
npm run build:desktop
node dist-desktop/stamp.mjs
```

Select the printed folder in **View → Use Custom Frontend**. A custom frontend
has access to your conversations and can run commands on connected computers.
Use **View → Restore Bundled Frontend** to switch back.

The upstream installer replaces this fork. The instructions below describe the
original project and are retained for reference.

<details>
<summary>Upstream documentation and attribution</summary>

# dither-code

[![Latest release](https://img.shields.io/github/v/release/alextyhwang/dither-code?display_name=tag&sort=semver&color=766dff)](https://github.com/alextyhwang/dither-code/releases/latest)
[![License](https://img.shields.io/badge/license-PolyForm%20Noncommercial-766dff)](LICENSE)

dither-code (formerly t3+) is an unofficial browser extension and experimental custom
frontend for [T3 Code](https://t3.codes). It adds a pixel-art interface with themes, usage
widgets, activity graphs, bot threads, sidebar profiles, screenshot mode, and a browser preview.
It decorates T3's existing interface and leaves T3's own data untouched.

<p align="center">
  <img src="docs/images/dither-code-launch.gif" alt="dither-code themes, widgets and activity" width="100%">
</p>

<sub>Names and usage numbers in the preview are made up. dither-code is not made by or affiliated
with the T3 Code team.</sub>

## Install

You need [Node](https://nodejs.org) 20 or newer.

```sh
npx dither-code
```

The installer asks whether to set up the browser, the desktop app, or both. Run the same command to
update, or use `npx dither-code remove` to undo the installation.

### Browser extension

```sh
npx dither-code browser
```

The installer supports Chromium browsers including Chrome, Helium, Ardia, Arc, Dia, Edge, and Brave.
You can also download the [latest release](https://github.com/alextyhwang/dither-code/releases/latest),
unzip it, choose **Load unpacked** in `chrome://extensions`, and reload `https://app.t3.codes`.

### T3 Code desktop app

```sh
npx dither-code desktop
```

The desktop build is experimental for macOS and Windows. Read the [desktop safety notes](docs/desktop.md)
before installing because the custom frontend has the access T3 grants its own interface.

### Coming from t3+

dither-code is the same project under a new name. Running `npx dither-code` updates an existing copy
and keeps its settings. Existing `[[t3plus:bot:v1]]` markers and setup files continue to work.

## Optional integrations

The extension works without integrations. Optional feed files can provide round-the-clock usage
history, profiles, bot status, Weather, Status, Tasks, Calendar, and Immich cards. Configure them for
your own machine in `src/personal.js`. See [the setup guide](docs/setup.md) for the feed layout,
privacy boundaries, and release setup.

## Privacy

The browser content script runs only on `https://app.t3.codes/*`. Its permissions are `storage`,
`alarms`, and the exact feed origins configured in `src/personal.js`. It does not call T3's API, read
cookies, or send T3 data elsewhere. Usage graphs read the numbers shown on T3's Usage page while it
is open and keep the resulting history in extension storage. Feed requests use exact URLs and do not
send cookies or follow redirects.

Predicted resets are the only automatic external requests. When a pool graph is visible, the
background worker checks public reset trackers at most every 15 minutes. The requests carry no
cookies or usage data, but the sites see the browser's IP address. Disable this in **Settings >
dither-code > More options > Predicted resets**.

The desktop build has the access T3 grants its own interface, including conversations, connected
computers, and commands. Read [docs/desktop.md](docs/desktop.md) before using it.

## Roadmap

The current release includes themes, home widgets, bot threads, profiles, screenshot mode, the
floating browser preview, the Assistant group, and the `npx dither-code` installer. Next priorities
are a lighter glow transition, a pull requests widget, profile improvements, and small CSS polish.
The project stays read-only toward T3, uses explicit hosts, avoids continuous repainting, and keeps
the overlay minimal.

## Building and developing

```sh
npm install
npm run build
```

Then load `dist/` as an unpacked extension in `chrome://extensions`.

| Command | Purpose |
| --- | --- |
| `npm run build` | Build the browser extension |
| `npm run build:desktop` | Build the desktop frontend |
| `npm run dev` | Rebuild on change |
| `npm test` | Run unit tests |
| `npm run verify` | Build and test before committing |
| `npm run harness` | Serve the T3-shaped test harness |
| `npm run screenshots` | Render harness scenarios |
| `npm run release:package` | Build the release ZIP |
| `npm run release:check` | Check the release ZIP against the harness |

T3 selectors live in `src/config.js`. Changes are recorded in [CHANGELOG.md](CHANGELOG.md), and
additional operational references cover the
[floating preview](docs/floating-preview.md), [assistant group](docs/assistant-group.md), and
[performance notes](docs/notes/PERFORMANCE.md).

## License

[PolyForm Noncommercial 1.0.0](LICENSE) permits noncommercial use, forks, and changes. Shared copies
must keep every `Required Notice:` line from [LICENSE](LICENSE). Commercial use requires separate
permission.

</details>
