# Changelog

Lipp Code is based on dither-code 0.33.1. Earlier entries describe the upstream project.

## 0.39.1 (2026-12-31)

- Captain portraits scale from 32 to 42 px wide, even when there is only one captain. Smaller status dots and tighter spacing leave more room for conversations. Labels, thread counts and hover gestures stay the same.

## 0.39.0 (2026-12-31)

- All 24 captain portraits now use a finer 56 × 52 grid with highlights, shadows and independently moving parts. Hover over a captain to play one short gesture. Moving away stops it, and returning plays it again.
- Portraits stay still at rest, on touch screens and with reduced motion enabled. The Original sidebar icons and saved captain profiles are unchanged.

## 0.38.0 (2026-12-31)

- Replace Entrada and Agenda in the Captains sidebar with **Precisa de você** and **Entregas**. Requests for approval, questions and failures are separated from running work.
- Track game builds, open source releases and product stories by area and project. Link a conversation, add acceptance criteria and change the stage from the board. Items in review also appear in **Precisa de você**.
- Right-click an open grouped conversation and choose **Acompanhar entrega** to start a local record. The Original view and T3 schedules stay unchanged.

## 0.37.0 (2026-12-31)

- All 24 captain portraits blink and have individual pixel animations in the grid. The mug steams and the octopus waves its tentacles. Names, status indicators and the Original view stay still.
- Turn motion off locally in **Gerenciar capitães → Animar capitães**. The grid also respects the system's reduced motion setting.

## 0.36.1 (2026-12-31)

- Keep conversations in every group on one line in the Captains view, including titles made up of numbers, punctuation or emoji. The Original view and ungrouped chats keep their existing spacing.

## 0.36.0 (2026-12-31)

- Switch between the original sidebar and a three-column captain grid beside the search field. The grid sits above your native groups and conversations. Lipp Code remembers your choice on this device.
- Open the main chat from a portrait or browse the group from its count. Customize a short display name, 24 pixel portraits from Captains and 12 colors. Existing group links, missions and notes carry over.
- Use Entrada and Em atividade to browse loaded chats or Agenda to open T3's scheduled tasks. Group headings use color and compact rows keep the project icon and provider together.

## 0.35.0 (2026-12-31)

- Choose an existing conversation as the captain of a native T3 group. Click the group name to open the captain and use the arrow to expand or collapse the group.
- Manage loaded conversations across shelves, a pixel portrait, a mission and private local notes. Shift + right-click opens T3's original context menu.
- Prepare messages to brief the captain, summarize progress, delegate work, coordinate with another captain or manage T3 routines. Review, paste and send in T3 to run them.

## 0.34.0 (2026-12-31)

- Choose OLED, Glass or Dither in Settings → Lipp Code.
- Read Codex limits for the selected account with a separate local fallback for each environment and instance. Show Antigravity quotas by model family.
- Use native T3 groups, folders and navigation. An optional compact sidebar preset keeps grouped chats on one line.
- Renaming a conversation no longer gives it bot behavior or adds its project to the optional feed. Existing titles remain unchanged.
- Installers and downloads now point at the Lipp Code fork.

## 0.33.1 (2026-12-29)

- **Predicted resets work with configured home feeds.** Public Codex and Claude tracker state is kept in extension storage and overlaid on the read-only feed, so the graph can show the predicted reset without modifying the published file.

## 0.33.0 (2026-12-28)

- **Ready-made themes.** Settings now starts with five: Glow, Coral, Wave, Sunset and Planet. One click
  sets the background, its pixels, the colors and the glass.
- **Your own** opens the controls for the style, color, wallpaper, pixel size and strength. It starts from
  the theme you had on, and the look you made is kept while you try the others.
- Wave, Sunset and Planet are also in the wallpaper list, so they work with any pixel style.

## 0.32.0 (2026-12-28)

- **t3+ is now called dither-code.** The name, the icon, the Settings entry and the terminal
  logo are new, and the repository is `alextyhwang/dither-code`. Your settings stay.
- The command is now `npx dither-code`. Run it once and it updates the copy you have, in the
  same folder; there is nothing to remove or load again.
- **The Codex, Claude, Activity and Usage graphs need no setup.** Click **Show my graphs** on the
  new-thread page once. dither-code reads the numbers from T3's own Usage page while it is open and
  keeps them in your browser. It works in the desktop app too. A usage feed still works and is only
  needed for history while T3 is closed.
- **Announced resets are on the graphs, before they happen.** When OpenAI or Anthropic says it will
  reset everyone's limits, the Codex or Claude pool shows it in purple as predicted, with a link to the
  post. dither-code asks three public trackers for this while a graph is on screen, at most every 15
  minutes; README, Privacy says what they see, and Settings has a switch.
- The graphs under the composer no longer show a scroll bar.
- **The interface takes the theme's color.** The send button, the Activity cells and the switches follow the
  glow's color, or the main color of your picture. Settings has a switch, **Match colors**.
- **A much shorter settings page.** The look and five switches come first; everything else is folded
  away below. Every setting you had is still there. A new install no longer shows a lone All tab with
  a warning in the sidebar.
- Usage page, Limits: Claude's monthly spend is left out like the other monthly limits, and a long
  account name no longer pushes the reset time out of its bar.
- **A sturdier installer.** `npx dither-code help` and `version` answer. A stuck or blocked download
  stops with the real reason and a link to install by hand, instead of blaming your Node version. A
  blocked clipboard no longer ends the setup, a long folder no longer hides that it was copied, and
  without a terminal it uses your browser when there is no desktop app.
- Bot threads can use `[[dither-code:bot:v1]]` in their title. `[[t3plus:bot:v1]]` still works.
- Release ZIPs are named `dither-code-vX.Y.Z.zip`. Install folders, feed files (`t3plus*.json`)
  and saved settings keep their old names inside, so nothing you set up breaks.

## 0.31.1 (2026-12-26)

- `npx t3plus` knows Ardia on macOS, Windows and Linux, and Arc and Dia on Windows. A default
  browser that isn't on its list is offered too when it's built on Chromium.
- In a browser whose profile folder isn't known, pressing d finishes the setup.
- The extension's description in the browser says what t3+ does.

## 0.31.0 (2026-12-26)

- `npx t3plus` now sets up your browser too. It asks where you use T3 Code: the desktop app, the
  browser or both. For the browser it finds your default one, puts the files in place, copies what
  you need to paste, and tells you when t3+ is running. `npx t3plus browser` goes straight there.
- The browser extension reloads itself within a minute after `npx t3plus` updates it. This needs
  one more permission, `alarms`, which shows no warning.
- Without the usage feed, the new-thread page no longer shows four cards that say "Waiting for the
  home feed".
- The installer has t3+'s dithered look in the terminal, starts faster, and is a third smaller.

## 0.30.2 (2026-12-26)

- **`npx t3plus` installs t3+ in the desktop app.** No Git needed. The earlier commands still work.

## 0.30.1 (2026-12-26)

- **A much shorter command for the desktop app:** `npx github:alextyhwang/t3plus#npx`. It needs Git; the
  longer one still works without it (`docs/desktop.md`).

## 0.30.0 (2026-12-26)

- **One command for the desktop app (experimental):** paste one `node` line to install t3+ in
  T3 Code for macOS or Windows. It explains the access t3+ gets, asks first, sets the custom
  frontend for you and opens the app. The same line updates it, or removes it with ` remove`
  after it. See `docs/desktop.md`.
- In the desktop app, the t3+ page says when T3 Code is newer than your copy.
- Not tested on a real Mac yet. If something looks wrong, **View > Restore Bundled Frontend**
  brings back the normal app.

## 0.29.0 (2026-12-26)

**T3 Code desktop app (experimental).** `stamp.mjs` makes a copy of your installed app's
interface with t3+ added, for the app's **View > Use Custom Frontend**. It works with macOS
and Windows apps, never changes the installed app, and one menu item undoes it. Feeds, Tasks
and Calendar still need the browser extension. A custom frontend has the app's full access,
so read [docs/desktop.md](docs/desktop.md) first. Signed-in use on a Mac is not tested yet.

**Screenshot mode covers the sidebar again.** T3 had changed its sidebar rows, so thread,
project, group and machine names there stayed real while the mode was on. If you shared a
picture taken recently, check it. Sidebar rows are now covered by default: any text t3+ does
not know to be harmless gets a stand-in, so the next change in T3 can't show a name.
Branches in thread details are covered too.

- The account icons on the Limits page are sharp.
- New pictures and a shorter tour in the README.

## 0.28.17 (2026-12-26)

Everything since 0.24.4 in one release.

**T3's Usage page**
- **Limits:** one panel per provider, with Session, Weekly and other limits side by
  side as compact dithered bars. With a home feed set up, the Claude and Codex panels
  start with their pool's wide graph: what is left, when it runs out at the usual
  pace, and the weekly resets. Claude's Fable limit and a free Codex account's
  monthly limit are left out.
- **Cost and Tokens:** the chart is drawn in dither pixels, and picking another time
  range zooms through time to it. The ranges are loaded ahead of time, so they open at once.
- Each has its own switch in Settings > t3+: **Usage page limits** and **Usage page
  charts**. Off shows T3's own.

**Pool charts**
- Scroll, or pinch on a trackpad, to zoom from the week in to one day with hour
  labels. Scroll sideways to pan, double-click for the week.
- One status per pool says when it runs out, hits the 5-hour limit or is back.
- Any thread shows its provider's pool in thread details, also when T3 has no usage
  section there. Without a home feed, T3's own rows stay.

**Sidebar**
- Routines sit side by side in groups, like pinned chats: by project, or by the names
  you list under **Routine groups** in Settings. A badge shows only what wants you,
  or the time to the next run. Nothing moves while the pointer is over the sidebar.
- Right-click any thread to move its project to a profile. This works in T3's flat
  sidebar, which has no project folders.
- Settling a thread opens the next one you see, not the next one in T3's own order.
- Opening Snoozed, Settled or Working no longer flashes rows in the wrong place.
- Titles are read right on T3 Nightly, which now marks project names like titles.

**Lighter:** the Usage page code runs only while that page is open.

## 0.24.4 (2026-12-10)

Everything since 0.19.2 in one release.

**Lighter and faster.** A T3 tab left open costs almost nothing: with nothing
happening t3+ no longer checks the page every 200 ms, and it stops watching
while the tab is hidden. Thread switches no longer make Chrome restyle the
whole page: t3+ uses no `:has()` rules outside the sidebar row layout, keeps
its page-wide settings while T3 swaps pages, and registers the new-thread
page's layout variables as non-inherited. Measured on live T3, a switch
between two threads now restyles about as many elements as T3 alone (18k,
was 105k), and switching to the new-thread page takes about half the
main-thread time it did. Bot faces and the glow are kept across page loads
instead of being drawn again, and the browser preview no longer queries the
page on every scroll. Details in `docs/notes/PERFORMANCE.md`.

**Sidebar**
- Title first is on by default: every thread row shows its title and time on
  top, then the project with the computer, PR and agent icons. Rows find their
  lines by position, so the layout reads the same on T3 Latest and Nightly
  (`tools/liveRows.mjs` checks a live tab of each).
- The Assistant group is now a row for the Assistant's project
  (`ASSISTANT_GROUP` in `src/personal.js`): it opens the project's new-thread
  draft, whose headline greets you, and its non-running threads sit flush
  under it. Running threads stay in T3's Working shelf as T3's own rows.
- **Routines.** Threads named in the new `routines` list in `t3plus.json` (by
  thread id or schedule id) show with the bots under a Routines header, named
  after their schedule, needs-you first and then by next run. A routine pops up
  above the inbox while it has an unread result, a question or a failure, and
  plays the working face while it runs. The bot list in Settings follows the
  bot feed.
- **Project profiles.** Right-click a project folder to choose its profile
  tab, or use the new Project profiles card in Settings. The choice is kept in
  the browser and Chrome Sync; `t3plus.json` is not changed.
- A better working face: the eyes read along a line, blink and glance up.

**Home cards**
- **Weather** and **Status** cards (server config `weather`, `services`,
  `extraServices`, `deviceLabels`; see `server/home_extras.py`): the next 12
  hours over a dithered temperature curve, and whether each configured service
  answered at the last check and each Tailscale device is online.
- Pool cards count resets within 3 hours of each other as one, show the 5-hour
  session limit as a band, and project each account through its weekly reset.
  The Activity heatmap uses the dither look.
- The new-thread page sits lower, and the row under its composer is clear.

**Tasks and Calendar**
- Tasks gets filters (All, Today, 3 days, Week, Done), Tomorrow and Dismiss in
  each row's menu, an Undo toast, relative due times and a **Work on this**
  action that starts an agent thread and then shows its live status. Tasks and
  Calendar show at once from memory and refresh in the background.
- The floating browser preview keeps the tab's aspect ratio, and the details
  card ends early so a docked preview fits below it.

**Removed:** the Immich photo widget and its thumbnail bridge (the server
publisher is unchanged).

## 0.19.2 (2026-11-30)

- Restored titles in the Assistant group when T3 gives the title and status lines the same height class.

## 0.19.1 (2026-11-27)

- Home widgets are back on the new-thread page. T3's November 26 update
  (pingdotgg/t3code da36859c) changed how it centers the new-thread composer,
  and t3+ no longer recognized the page. t3+ now recognizes both the new and
  the old layout.

## 0.19.0 (2026-11-17)

**Faster.** Much less work in your T3 tab. Measured with the new
`npm run perf` session against 0.18.2, both built with the same feed folder
(main-thread time t3+ adds to the page, medians of 3 runs):

| phase | 0.18.2 | 0.19.0 | change |
|---|---|---|---|
| page load | 185 ms | 133 ms | -28% |
| 12 s idle | 103 ms | 14 ms | -86% |
| 12 s of a reply streaming | 101 ms | 17 ms | -83% |
| 4 route changes | 41 ms | 9 ms | -78% |
| new-thread page (widgets) | 429 ms | 189 ms | -56% |
| reload | 147 ms | 99 ms | -33% |

Style recalculations in 12 idle seconds fell from 728 to 8, and t3+ runs no script at
all in a hidden tab (4.5 ms per 12 s before).

- Working and needs-you bot faces play as animated PNGs, which Chrome runs off the
  main thread. The old keyframe animation recalculated style 60 times a second for as
  long as a bot was busy.
- The glow renders once per page load instead of twice, and its sprite is drawn on
  the CPU.
- Hidden tabs run no DOM checks; one check runs when the tab shows again.
- Unchanged feed polls no longer rewrite their caches, and Chrome Sync and the
  page-storage copy are written only when a value changed.
- The Settings panel is drawn only while it is on screen, bot faces share one canvas,
  and the pixel charts repaint only when their pixel size changes.

**Rewritten setup.** The source was restructured with no visible change, around one
setup file:

- `src/personal.js` holds every host and id, and `src/hosts.js` derives each URL from
  it. It ships empty, so the release ZIP fetches nothing, as before.
- **If you build with feeds:** `T3PLUS_FEED_BASE` and `t3plus.local.json` are no longer
  read. Set `FEED_BASE` in `src/personal.js` and add its origin to `host_permissions`
  in `manifest.json` (which replaces `manifest.base.json`). See docs/setup.md.
- Stopping t3+ (an extension reload) can no longer be undone by a late feed response,
  and storage read/write failures are logged instead of swallowed.
- The home feed no longer publishes fields nothing reads, and the bot feed no longer
  publishes message bodies.

**New.**

- Bot rows show what the bot is doing instead of its latest message: approvals and
  questions first, then running work, open threads or All caught up. Scheduled bots
  show their next update in your local time.
- Sidebar statuses show T3's icon and time without the word (Working, Done,
  Approval, Input), on bot rows too. Under Title first, a pinned row's pin sits next to
  its project icon.
- Bundled Aurora, Contours and Facets wallpapers in Appearance.
- Widgets and the details card match the composer's real material, including custom
  themes and transparency preferences.
- A floating browser preview below thread details, with Expand into the upper chat
  column (docs/floating-preview.md).
- Optional, when configured in `src/personal.js`: an Assistant group that puts your
  bots on top with one router bot's threads under it (docs/assistant-group.md), and
  Tasks, Calendar and Immich photos in new-thread details.
- Bot rows are found even while T3 briefly drops a row's hidden title copy, and a
  restored custom bot marker that matches no rows falls back to the built-in one.

**Development.** `npm run perf` measures what t3+ costs a T3 tab over a scripted
session (docs/notes/PERFORMANCE.md), and `npm run release:check` loads the release ZIP
in Chromium against the harness fixture. The mirror-publishing tooling is gone.

## 0.18.2 (2026-11-12)
- Compact sidebar: fix an empty sidebar after the latest nightly. When T3 wraps the
  header, search and thread list in one block, t3+ hid the whole block because it
  holds the logo. t3+ now hides only the logo row itself and keeps the profile strip
  right above the thread list.

## 0.18.1 (2026-11-12)
- GitHub Actions builds versioned downloads in both repositories. Private releases
  include the configured feeds. Public publishing is an explicit workflow choice;
  it triggers a public release built without personal feeds.
- Publishing exports only allowed source paths and scans for private details.
  Private files and commit history stay in the private repository.
- Compact sidebar: keep the T3 Code logo hidden and search controls aligned when
  the profile strip precedes the logo after a nightly update.
- The repo is developed privately and mirrored here with `npm run publish:public`, which
  checks for private details and can cut a release (docs/publishing.md).
- `node build.mjs --public` builds without a feed folder (used for release zips).

## 0.18.0 (2026-11-12)
- Ready to publish: a short README with screenshots (docs/images), setup details in
  docs/setup.md, and no personal setup in
  the repo.
- The feed folder is set at build time (`T3PLUS_FEED_BASE` or an untracked
  `t3plus.local.json`). Built without one, t3+ fetches nothing.
- Feed publishers read their folders, the `t3` CLI, the time zone and the two optional
  sources (a Codex limits-history service and a tokens-per-day activity source) from
  environment variables or an untracked `server/config.local.json`
  (`server/feedconfig.py`). The task installer takes `-Python`.
- Example profiles, tests and harness fixtures use neutral names.
- License: PolyForm Noncommercial 1.0.0 (forks allowed with credit; no commercial use).

## 0.17.0 (2026-11-12)
- **Screenshot mode** (Settings → t3+, or Alt+Shift+D): believable stand-ins for thread
  titles, project names (with matching letter badges), branches, machine names, profile
  and bot names, and message text, so the UI can be shared without personal details.
  Widgets stay real. A read-only cover: only visible text nodes change, each restored
  when the mode is turned off; T3's data, the composer and hidden titles are untouched.
- Title first: rows with an environment or worktree line no longer overlap or squeeze
  the title, and the second line stays put on hover. Settle is just its check mark.
- Settings now also keep a copy in T3's page storage, restored when the extension is
  removed and loaded again (even with Chrome Sync off).
- New-thread hero sits a little higher again (35% of the spare height above it).
- Removed Chat width and Chat text size.

## 0.16.0 (2026-11-12)
- Thread details: with T3's **Usage limits** shown, its rows are replaced by the pool chart
  of the provider in the composer (Codex pool or Claude pool, the home widget card). On
  the new-thread page usage limits are left out of thread details (the widgets show them).
- Thread details card uses the same material as the widget cards and glass composer.
- New-thread glow spread reduced to 1.15x (the thread glow is unchanged).
- "Home widgets" setting is now **Usage widgets** (same stored value) and covers both.

## 0.15.0 (2026-11-12)
- t3+ has its own **t3+** entry in T3's Settings sidebar (after Appearance), and the
  toolbar icon opens it. The panel is consolidated: Look (background, style, look,
  intensity, glass), Features, Bots, and a collapsed **Advanced** (accent, pixel size,
  glass on/off, profile source, backup, reset). Storage keys and the settings schema are
  unchanged, so 0.14 settings carry over; "Pixel dither" off now reads as Look = Smooth.
- **Title first** (default off): thread rows show the title on top, then project · branch.
- **Chat width** and **Chat text size** (from the upstream PR scan: #27575, #33633).
- Extension icon: a pixel-art plus with a dithered glow (SVG source + PNGs).
- New-thread page: the headline, composer and widgets are centered (slightly low) in the
  pane, and the glow spreads a little wider there (1.15x); it shrinks smoothly into the thread glow
  (a crossfade of two crisp sprites, composited transform + opacity).
- Performance: streaming chat text no longer schedules DOM checks; the hover-card
  observer watches only `<body>`'s children and portals; theme colors are cached; bot
  faces are ~1 KB PNGs instead of up to ~40 KB SVGs; the home feed is fetched only while
  the widgets are on screen and the bot feed only while bots exist. Server: one Python
  process for both publishers (no PowerShell wrapper), and the external activity source is
  cached for 30 minutes.
- Hover-card title selector also accepts `font-semibold` (T3's open redesign PRs).

## 0.14.0 (2026-11-12)
- Settings survive updates and reinstalls: fixed extension ID (manifest key), Chrome Sync
  mirror with restore on a fresh install, and Export / Import in Settings → Backup.
- The sidebar's top row (search and its icons) lines up with T3's sidebar button and the
  breadcrumbs.

## 0.13.0 (2026-11-12)
- Football avatar on the diagonal and fatter; idle faces keep their eyes open.
- Bot hover card shows the bot's face and clean name (no `[[t3plus:bot:v1]]`).
- Glow slides in 150 ms; the DOM watcher runs unthrottled for 600 ms after a navigation.
- New-thread glow sits around the composer again.
- Compact sidebar header (default on): T3 logo row hidden, sidebar button before the breadcrumbs.

## 0.12.1
- No false "composer editor without hooks" warning on Settings (T3's font preview).

## 0.12.0
- Hover tooltips (T3 style and motion) on the heatmap and all charts, with a crosshair.
- Glow drawn once as a sprite and moved with animated CSS lengths.
- Defaults: glass strength 85, intensity 45; glow spread 10% smaller.
- Football and Basketball avatars.

## 0.11.0
- Activity = AI tokens per day from an external activity source; Claude pool weighted by plan (Max = 5x Pro).
- Bot rows show one status signal (face + T3's label).

## 0.10.0
- Home widgets compacted: Codex pool, Claude pool, Activity, Usage.

## 0.9.0
- Home widgets on the new-thread page; dither shows on that page.

## 0.8.0 and earlier
- Pixel dither styles (Bayer, Grain, Spectrum), realistic Settings preview, bot names
  that follow T3's title styling, bot moods and faces, profiles, glass composer.
