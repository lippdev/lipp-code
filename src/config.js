// DOM hooks and constants that depend on T3 Code's private UI.
//
// T3 Nightly changes often. Most T3 selectors dither-code relies on live in this file.
// Composer/Appearance hooks were verified against pingdotgg/t3code @ 5e6cc2b8
// (2026-09-08); sidebar, workspace and composer-shell hooks against @ 9ef259e5
// (2026-11-11):
//   apps/web/src/components/chat/ChatComposer.tsx        composer surface/body
//   apps/web/src/components/chat/ComposerSurface.tsx     composer-shell glass layer
//   apps/web/src/components/ComposerPromptEditor.tsx     composer editor
//   apps/web/src/components/ChatView.tsx                 conversation area, composer overlay
//   apps/web/src/lib/workspaceFocus.ts                   data-workspace-area
//   apps/web/src/components/ui/sidebar.tsx               sidebar-inner, scroll area
//   apps/web/src/components/sidebar/SidebarThreadRow.tsx data-thread-item, data-sidebar-row/-parent
//   apps/web/src/components/sidebar/SidebarProjectFolderHeader.tsx  folder:<logicalProjectKey>
//   apps/web/src/components/settings/SettingsPanels.tsx  Appearance sections
// When one breaks, update it here and in src/styles/content.css (the CSS file
// repeats the composer/backdrop selectors because manifest CSS cannot import JS).

const TOOLTIP_POPUP = '[data-slot="tooltip-popup"]';
/** Lines of a sidebar thread row (SidebarThreadRow.tsx): the body holds the top line (project, status slot) and the title line. */
const ROW_BODY = ".relative.z-10";
const ROW_TOP_LINE = ".h-5";
const ROW_PROJECT = ".truncate";
const CHAT_COLUMN_MAXIMIZED_AWAY_ATTR = "data-chat-column-maximized-away";

export const T3_SELECTORS = Object.freeze({
  /** Rounded composer card that wraps the body and footer. */
  composerSurface: '[data-chat-composer-surface="true"]',
  /** Padded body holding the Lexical editor. Its parent is the fallback card. */
  composerBody: '[data-chat-composer-body="true"]',
  /** Lexical contenteditable. Used only to detect a composer, never touched. */
  composerEditor: '[data-testid="composer-editor"]',
  /** T3's composer shell; its ::before is T3's own glass layer, tuned by CSS variables. */
  composerShell: '[data-slot="composer-shell"]',
  composerHost: '[data-slot="composer-host"]',
  composerMainSurface: '[data-chat-composer-main-surface]',

  /** Conversation pane behind the timeline and composer: hosts the dither-code backdrop layer. */
  conversationArea: '[data-workspace-area="conversation"]',
  /** Composer overlay; its parent is the fallback backdrop host. On the new-thread
   *  page (draft hero) it fills the pane (`inset-0`, a flex column since T3 @ da36859c,
   *  2026-11-26; `items-center` before); in a thread it is docked (`inset-x-0 bottom-0`). */
  composerOverlay: '[data-chat-composer-overlay="true"]',
  /** Any of these classes on the composer overlay marks the draft hero (current, then older T3). */
  heroOverlayClasses: Object.freeze(["inset-0", "items-center"]),
  /** Where T3's chat composer lives (ChatView.tsx: the overlay is workspace area "composer"). Editors
   *  outside it (e.g. the font preview on Settings > Appearance) are not chat composers. */
  chatComposerArea: '[data-chat-composer-overlay="true"], [data-workspace-area="composer"], [data-workspace-area="conversation"]',
  /** The composer stack inside the overlay; the draft headline hangs above it (bottom-full). */
  composerStack: '[data-chat-composer-stack="true"]',
  /** Appearance page sections, in render order. dither-code appends after the last one found. */
  appearanceSections: ["section#appearance", "section#appearance-interface"],
  /** T3's thread details panel card (ThreadDetailsPanel) and its usage limits section. */
  threadDetailsCard: "[data-thread-details-card]",
  draftProjectTrigger: "[data-draft-project-trigger]",
  /** The sidebar's New thread button (Sidebar.tsx onNewThread): T3's "New thread in" palette, or a draft in a one-project scope. */
  newThreadButton: 'button[aria-label="New thread"]',
  /** T3's command palette dialog (CommandPalette.tsx). */
  commandPalette: '[data-command-palette="true"]',
  threadDetailsUsage: 'section[aria-label="Usage limits"]',
  /** The Usage page chart (UsageProviderChart): since 2026-12 an unnamed SVG known by its fixed viewBox (its name
   *  moved to a hidden table); before that, "Daily processed tokens by provider". */
  usageChart: 'svg[viewBox="0 0 960 260"][preserveAspectRatio="none"], svg[role="img"][aria-label$=" by provider"]',
  /** The Usage page's environment and provider filters, in its breadcrumb. */
  usageFilters: 'nav[aria-label="Usage breadcrumb"] button',
  /** Present only on the Usage page's Limits tab (UsagePage.tsx), whether T3 shows the page full size or as
   *  a dialog: the refresh button's label for that tab, else the pressed Limits toggle. */
  usageLimitsTab: 'button[aria-label="Refresh limits"], button[data-slot="toggle"][aria-pressed="true"][title^="Limits"]',
  /** T3's ScrollArea viewport (ui/scroll-area.tsx). */
  scrollViewport: '[data-slot="scroll-area-viewport"]',
  /** The composer's model picker; its aria-label names the model ("Claude Opus 5.5, High"). */
  modelPicker: "[data-chat-provider-model-picker]",
  /** The chat's scrolling message list (MessagesTimeline). Mutations inside it are streaming text. */
  messageList: ".messages-timeline-scroll",

  /** ThreadPreviewMiniPlayer / ChatCanvas, checked against upstream 9ef259e5.
   * Only browser mini players: device previews and the right panel stay native. */
  floatingBrowser: 'section[data-preview-mini-player^="browser:"][aria-label="Floating browser preview"]',
  previewSourceAttr: "data-preview-mini-player",
  previewResize: "[data-preview-mini-player-resize]",
  previewClose: 'button[aria-label="Close floating preview"]',
  nativeBrowserSurface: "[data-browser-surface-slot]",
  /** ServerBrowserSurface.tsx: the page canvas fills a flex-1 box above T3's control strip. */
  serverBrowserSurface: "[data-server-browser-surface]",
  serverBrowserCanvas: "[data-server-browser-surface] canvas",
  chatCanvas: "[data-chat-canvas]",
  detailsPanelAttr: "data-thread-details-panel",
  chatColumn: "[data-chat-column]",
  /** On the chat column while the browser preview is maximized over it. */
  chatColumnMaximizedAwayAttr: CHAT_COLUMN_MAXIMIZED_AWAY_ATTR,
  chatColumnHidden: `[inert], [${CHAT_COLUMN_MAXIMIZED_AWAY_ATTR}="true"]`,
  threadFindBar: "[data-thread-find-bar]",
  previewThreadDetails: '[data-workspace-area="details"][aria-label="Thread details"]',
  sidebarGap: '[data-slot="sidebar-gap"]',

  /** Sidebar panel. Several can exist (left/right); dither-code picks the one with thread rows. */
  sidebarInner: '[data-slot="sidebar-inner"]',
  /** Scrolling list area inside the sidebar; the profile bar goes right above its root. */
  sidebarContent: '[data-slot="sidebar-content"]',
  sidebarSearch: 'input[type="search"][role="combobox"]',
  sidebarSection: 'button[data-sidebar-row^="shelf:"]',
  sidebarOutline: '[data-testid="sidebar-row-outline"]',
  /** Sidebar groups: the search row (search, filter, new project, new chat) and the list's own groups. */
  sidebarGroup: '[data-slot="sidebar-group"]',
  /** The "T3 Code" wordmark link in the sidebar's logo row (apps/web Sidebar header). */
  homeLink: 'a[aria-label="T3 Code home"]',
  /** Every keyboard-navigable sidebar row. Value: thread key, folder:<key>, shelf:<name>, draft:<id>. */
  sidebarRow: "[data-sidebar-row]",
  sidebarRowAttr: "data-sidebar-row",
  // The same native group can have an outline on several shelves.
  groupHeader: 'button[data-sidebar-row^="group:"][aria-expanded]',
  groupLabel: ':scope > span[dir]',
  groupedRow: '[data-thread-item] [data-sidebar-parent^="group:"][data-sidebar-row]',
  settledShelf: '[data-sidebar-row="shelf:settled"]',
  settledMore: '[data-sidebar-row="settled:more"]',
  /** Inside a thread row: the body holding its lines, the top line in that body, and the project name on the top line. */
  rowBody: `:scope > ${ROW_BODY}`,
  rowTopLine: `:scope > ${ROW_TOP_LINE}`,
  rowProject: `:scope > ${ROW_PROJECT}`,
  /** The project name of a card row, from the row itself (rowBody > rowTopLine > rowProject). */
  rowProjectName: `:scope > ${ROW_BODY} > ${ROW_TOP_LINE} > ${ROW_PROJECT}`,
  /** Class of T3's status/time slot on the top line. */
  rowStatusSlotClass: "group/sidebar-status-slot",
  /** The sidebar's outer wrapper (ui/sidebar.tsx); data-sidebar-state="expanded" | "collapsed". */
  sidebarWrapper: '[data-slot="sidebar-wrapper"]',
  /** T3's fixed sidebar toggle, and the chat header it moves into while the compact header is on. */
  sidebarControl: "[data-sidebar-control]",
  chatHeader: "[data-chat-header]",
  /** The open thread's breadcrumb in the chat header; its <h2> is the thread title. */
  threadBreadcrumb: '[aria-label="Thread breadcrumb"]',
  /** T3's tooltip popups, portaled to <body>. */
  tooltipPopup: TOOLTIP_POPUP,
  /** The thread hover card's title line (ThreadHoverCard.tsx): first line of T3's tooltip popup.
   *  T3 main uses font-medium; the open redesign stack (#28839-#28845) switches it to font-semibold. */
  hoverCardTitle: `${TOOLTIP_POPUP} div.truncate:is(.font-medium, .font-semibold)`,
  /** Settings sidebar links (one per settings page), and the Appearance one dither-code follows. */
  settingsSectionLink: "[data-settings-section]",
  settingsAppearanceLink: '[data-settings-section="/settings/appearance"]',
  /** The settings page's scroller, and the column inside it that holds the page's sections. */
  settingsPageScroll: "[data-settings-page-scroll]",
  settingsPage: "[data-settings-page-scroll] > div",
  /** <li> around a thread row. Value: thread key "<environmentId>:<threadId>". */
  threadItem: "[data-thread-item]",
  /** <li> around a project folder header (Boring/project-grouped sidebar). */
  projectFolderItem: '[data-testid="sidebar-project-folder"]',
  /** T3's thread list (Sidebar.tsx): a flex column <ul role="presentation"> whose
   *  direct children are the row <li>s, shelf headers and the draft block. */
  threadList: '[data-slot="sidebar-content"] ul[role="presentation"]',
});

/** Prefixes of data-sidebar-row / data-sidebar-parent values. */
export const SIDEBAR_ROW_PREFIX = Object.freeze({
  folder: "folder:",
  shelf: "shelf:",
  draft: "draft:",
});

// T3 can retarget an existing row or change a status without adding DOM nodes.
export const GROUP_ATTRIBUTES = Object.freeze([
  "data-sidebar-row", "data-sidebar-parent", "aria-expanded", "aria-busy", "aria-label",
]);

// T3 composer draft persistence; read only the current draft's identity fields.
export const T3_DRAFTS_STORAGE_KEY = "t3code:composer-drafts:v1";

/** Path of T3's Settings -> Appearance page. */
export const APPEARANCE_ROUTE = /\/settings\/appearance\/?$/;

/** Attributes and ids dither-code owns. */
export const T3PLUS = Object.freeze({
  /** On <html>: "half-circle" | "image" while a background is shown. */
  modeAttr: "data-t3plus-backdrop",
  /** On <html>: present while the glass composer is on. */
  glassAttr: "data-t3plus-glass",
  /** Set on fallback composer surfaces that lack T3's surface attribute. */
  surfaceAttr: "data-t3plus-surface",
  /** Set on the composer overlay's parent when T3's conversation-area hook is missing. */
  backdropHostAttr: "data-t3plus-backdrop-host",
  panelId: "t3plus-appearance",
  profileBarId: "t3plus-profilebar",
  /** Marks sidebar rows dither-code hid for the active profile (together with `hidden`). */
  filteredAttr: "data-t3plus-filtered",
  /** Marks the open thread's row when it is outside the active profile. */
  outsideAttr: "data-t3plus-outside",
  /** On the dither-code entry in T3's Settings sidebar. */
  settingsNavAttr: "data-t3plus-settings-nav",
  /** The home widgets under T3's new-thread composer. */
  homeId: "t3plus-home",
  /** On a browser mini player while the fixed compact/expanded layout is applied. */
  floatingAttr: "data-t3plus-floating",
  previewDragAttr: "data-t3plus-preview-drag",
  previewControlsAttr: "data-t3plus-preview-controls",
  previewToolbarAttr: "data-t3plus-preview-toolbar",
  /** On <html> while the compact sidebar header is on. */
  compactAttr: "data-t3plus-compact-sidebar",
  /** On T3's logo row (the sidebar header that holds the home link); hidden by the compact header. */
  logoRowAttr: "data-t3plus-logo-row",
  /** On <html> while sidebar rows show the title first. */
  titleFirstAttr: "data-t3plus-title-first",
  /** On T3's usage limits section while the dither-code pool replaces its rows. */
  detailsPoolAttr: "data-t3plus-details-pool",
  /** On <html> while screenshot mode covers T3's text. */
  demoAttr: "data-t3plus-demo",
  /** On <html> while the dither-code settings section is open. */
  uiAccentAttr: "data-t3plus-ui",
  settingsAttr: "data-t3plus-settings",
  /** On <html> while T3's sidebar control is shown in the chat header (sidebar open). */
  controlInHeaderAttr: "data-t3plus-control-in-header",
  /** On <html> while the home widgets are shown. */
  homeAttr: "data-t3plus-home",
  /** On T3's new-thread composer overlay while the home widgets show: its layout variables live there, not on <html>. */
  heroAttr: "data-t3plus-hero",
  /** On T3's "Usage limits" details section while the new-thread page shows (its widgets show both pools). */
  usageHiddenAttr: "data-t3plus-usage-hidden",
  /** On T3's Usage page content while its Limits tab shows (usagePage.js). */
  usagePageAttr: "data-t3plus-usage-page",
  /** On each provider section of the Limits tab: "claude" or "codex" where dither-code adds the pool's graph, else empty. */
  limitsSectionAttr: "data-t3plus-limits-section",
  /** On each limit (Session, Weekly, ...) inside those sections; "hidden" on the ones dither-code leaves out. */
  limitCardAttr: "data-t3plus-limit-card",
  /** On elements dither-code inserted into T3's DOM (bot avatars). */
  ownedAttr: "data-t3plus-owned",
  /** On an Assistant group <li> (T3's own or a dither-code stand-in): "header" | "item" | "end". */
  groupAttr: "data-t3plus-group",
  /** On the Assistant header while one of its thread rows shows below it. */
  groupItemsAttr: "data-t3plus-group-items",
  /** On a dither-code stand-in <li>, drawn when T3 renders no row for a group thread. Value: thread key. */
  standInAttr: "data-t3plus-standin",
  /** On the visible title span of a group row with sub-threads: the count. */
  subCountAttr: "data-t3plus-subcount",
  /** Marks the read-only Assistant tasks section inside Thread Details. */
  detailsTasksAttr: "data-t3plus-details-tasks",
  detailsTasksLayoutAttr: "data-t3plus-tasks-layout",
  detailsTasksHostAttr: "data-t3plus-tasks-host",
});

export const STORAGE_KEYS = Object.freeze({
  settings: "t3plus.settings.v1",
  image: "t3plus.image.v1",
  /** Active profile and last thread per profile (viewing choices; local by design). */
  profileView: "t3plus.profileView.v1",
  /** Last good copy of the server t3plus.json, with its fetch time. */
  configCache: "t3plus.config.cache.v1",
  /** Optional local override of t3plus.json, and which source to use. */
  configLocal: "t3plus.config.local.v1",
  /** Per-bot presentation: shape and color. */
  bots: "t3plus.bots.v1",
  /** Bot threads seen in the sidebar, so Settings can list them. */
  knownBots: "t3plus.knownBots.v1",
  /** Last good copy of t3plus-bots.json (latest message per bot). */
  botFeedCache: "t3plus.botFeed.cache.v1",
  /** Last good copy of t3plus-home.json (home widget data). */
  homeFeedCache: "t3plus.homeFeed.cache.v1",
  /** What T3's Usage page showed: limits, their history and daily amounts (pageUsage.js). */
  pageUsage: "t3plus.pageUsage.v1",
  codexReadings: "lipp.codexReadings.v1",
  captains: "lipp.captains.v1",
  captainView: "lipp.captainView.v1",
  captainMotion: "lipp.captainMotion.v1",
  deliveries: "lipp.deliveries.v1",
  resetSignal: "t3plus.resetSignal.v1",
  /** Assistant group view state: { expanded } (a viewing choice, local). */
  assistantGroup: "t3plus.assistantGroup.v1",
  /** Project -> profile choices made in dither-code, on top of t3plus.json (projectProfiles.js). */
  projectProfiles: "t3plus.projectProfiles.v1",
  /** Project folders seen in the sidebar, so Settings can list them. */
  knownProjects: "t3plus.knownProjects.v1",
  /** Encoded bot faces, reused across page loads (artCache.js). Never synced or exported. */
  artCache: "t3plus.artCache.v1",
  /** The last few rendered glow sprites, by render key (artCache.js createGlowCache). Never synced or exported. */
  glowCache: "t3plus.glowCache.v1",
});

const options = (list) => Object.freeze(list.map(([value, label]) => Object.freeze({ value, label })));
const optionValues = (list) => Object.freeze(list.map(({ value }) => value));

/** Background styles (settings composerGradient.mode), with their Settings labels. */
export const GRADIENT_MODE_OPTIONS = options([["half-circle", "Glow"], ["image", "Image"]]);
export const GRADIENT_MODES = optionValues(GRADIENT_MODE_OPTIONS);
/** Dither cell sizes (composerGradient.ditherSize); each has a CSS size in DITHER_CELL_CSS. */
export const DITHER_SIZE_OPTIONS = options([["fine", "Fine"], ["medium", "Medium"], ["large", "Large"]]);
export const DITHER_SIZES = optionValues(DITHER_SIZE_OPTIONS);
/** The three background styles (composerGradient.ditherStyle). All are pixel art in the bot avatars' style. */
export const DITHER_STYLE_OPTIONS = options([["bayer", "Bayer"], ["grain", "Grain"], ["spectrum", "Spectrum"]]);
export const DITHER_STYLES = optionValues(DITHER_STYLE_OPTIONS);
/** Original, locally packaged wallpapers. IDs are saved; asset contents are not. */
export const WALLPAPERS = Object.freeze([
  { id: "sample", label: "Spectrum", path: "assets/sample-spectrum.svg" },
  { id: "aurora", label: "Aurora", path: "assets/wallpaper-aurora.svg" },
  { id: "contours", label: "Contours", path: "assets/wallpaper-contours.svg" },
  { id: "facets", label: "Facets", path: "assets/wallpaper-facets.svg" },
  { id: "wave", label: "Wave", path: "assets/wallpaper-wave.webp" },
  { id: "sunset", label: "Sunset", path: "assets/wallpaper-sunset.webp" },
  { id: "planet", label: "Planet", path: "assets/wallpaper-planet.webp" },
].map(Object.freeze));
export const IMAGE_SOURCES = Object.freeze([...WALLPAPERS.map(({ id }) => id), "upload"]);

export const DEFAULT_SETTINGS = Object.freeze({
  version: 3,
  /** The background behind the composer (kept under its v1 name so v1 choices carry over). */
  composerGradient: Object.freeze({
    enabled: true,
    mode: "half-circle",
    /** "theme" follows T3's --primary; otherwise a #rrggbb color. */
    accent: "theme",
    /** 0-100. */
    intensity: 45,
    imageSource: "sample",
    /** Draw the background as a real ordered dither (pixelated), like the bot avatars. */
    /** T3's send button, the Activity cells and dither-code's switches take the theme's color (uiAccent.js). */
    matchColors: true,
    dither: true,
    /** Dither cell size: "fine" (the bot avatars' pixel), "medium" or "large". */
    ditherSize: "medium",
    /** Pixel dither style: "bayer" (crosshatch), "grain" (organic noise) or "spectrum" (hue-shifting tones). */
    ditherStyle: "bayer",
  }),
  glass: Object.freeze({
    enabled: true,
    /** 0-100: how see-through the composer card is. */
    strength: 85,
  }),
  /** The look someone made themselves, kept while a ready-made theme is on (themes.js): { composerGradient, glass }. */
  ownLook: null,
  home: Object.freeze({
    /** Activity, limits and spend under the new-thread composer. */
    widgets: true,
  }),
  usagePage: Object.freeze({
    /** The Limits tab of T3's Usage page: provider panels, pool graphs and dithered bars (usagePage.js). */
    limits: true,
    /** Its Cost and Tokens charts: dithered, with a zoom between time ranges (usageDither.js). */
    charts: true,
    /** Mark announced Codex and Claude resets on pool graphs. */
    predictedResets: true,
  }),
  demo: Object.freeze({
    /** Screenshot mode: stand-in titles, projects and message text (demoMode.js). */
    enabled: false,
  }),
});

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** An accent value (settings, profile colors): "theme" or a lowercase #rrggbb, else the fallback. */
export function normalizeAccent(value, fallback = "theme") {
  if (value === "theme") return "theme";
  return typeof value === "string" && HEX_COLOR.test(value) ? value.toLowerCase() : fallback;
}

/** Packaged sample image, relative to the extension root. */
export const SAMPLE_IMAGE_PATH = WALLPAPERS[0].path;

/**
 * Dither cell size in CSS px (settings composerGradient.ditherSize). "fine"
 * matches one pixel of a 32 px bot avatar (32 / 24 px). Sizes are in CSS px,
 * not device px: on a 2x Retina display a 2-device-pixel cell was only 1 CSS px
 * and the dither vanished.
 */
export const DITHER_CELL_CSS = Object.freeze({ fine: 4 / 3, medium: 2, large: 3 });

export const IMAGE_LIMITS = Object.freeze({
  /** Files above this are rejected before decoding. */
  maxInputBytes: 15 * 1024 * 1024,
  /** Longest edge after downscaling. */
  maxEdgePx: 1600,
  /** Hard cap on the stored data URL (chrome.storage.local quota is 10 MB). */
  maxStoredChars: 3 * 1024 * 1024,
  acceptedTypes: Object.freeze(["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif"]),
});

const MAX_BOTS = 24;
export const BOT_LIMITS = Object.freeze({
  /** Maximum entries in the optional compatibility feed. */
  maxKnownBots: MAX_BOTS * 2,
  /** Longest preview text kept from the bot feed. */
  maxPreviewChars: 280,
});

/** How often the bot feed (latest message per bot) is re-read while the tab is visible. */
export const BOT_FEED_POLL_MS = 60 * 1000;
/** How often the home feed is re-read while the tab is visible. */
export const HOME_FEED_POLL_MS = 2 * 60 * 1000;

export const CONFIG_LIMITS = Object.freeze({
  /** Largest t3plus.json accepted, in characters. */
  maxChars: 256 * 1024,
  maxProfiles: 12,
  maxProjectsPerProfile: 500,
  maxThreadsPerProfile: 2000,
  /** A cached server copy older than this is refreshed when the tab becomes visible. */
  staleAfterMs: 5 * 60 * 1000,
});

/** Minimum gap between DOM checks triggered by mutations, in ms. */
export const DOM_CHECK_THROTTLE_MS = 200;
