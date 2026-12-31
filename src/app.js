import { createAppearancePanel, ensurePanelMounted, findAppearanceContainer } from "./appearancePanel.js";
import { SETTINGS_ROUTE, createSettingsNavItem, findSettingsNavAnchor, findSettingsPage } from "./settingsSection.js";
import { parseRowStatus, requestKind } from "./threadStatus.js";
import { routerNavigate } from "./assistantHome.js";
import { applyComposerTheme, syncBackdropAnchor, syncBackdropHosts, syncComposerSurfaces } from "./composer.js";
import { BOT_FEED_POLL_MS, DOM_CHECK_THROTTLE_MS, GROUP_ATTRIBUTES, HOME_FEED_POLL_MS, IMAGE_SOURCES, SAMPLE_IMAGE_PATH, T3_SELECTORS, T3PLUS, WALLPAPERS } from "./config.js";
import { createHomeView } from "./homeWidgets.js";
import { syncGlassMaterial, clearGlassMaterial } from "./glassMaterial.js";
import { threadIdFromKey, threadKeyFromPath, threadPath } from "./threadKey.js";
import { routeAnchor, routePath } from "./route.js";
import { DRAFT_DETAILS_ATTRIBUTES, createDraftDetails, detailsContentHost } from "./draftDetails.js";
import { createUsageDither } from "./usageDither.js";
import { createUsageReader } from "./pageUsage.js";
import { createUsagePage } from "./usagePage.js";
import { createDemoMode } from "./demoMode.js";
import { activeProvider } from "./activeCodex.js";
import { providerKind } from "./homeData.js";
import { createDomWatcher } from "./domWatcher.js";
import { createCaptains } from "./captains.js";
import { createFloatingPreview } from "./floatingPreview.js";
import { computeComposerTheme } from "./gradient.js";
import { rainTile, themeOf, withTheme } from "./themes.js";
import { parseHex, uiColors } from "./uiAccent.js";
import { dataUrlToBlob, prepareImageFile } from "./imageStore.js";
import { defaultSettings } from "./settings.js";
import { findSidebarInner, scanSidebar } from "./sidebar.js";

/**
 * Wires storage, the background, glass composer, usage and task widgets,
 * the Appearance panel, and the DOM watcher. Everything browser-specific comes
 * in through `deps`, so tests can run this in jsdom.
 *
 * deps: {
 *   win, doc,
 *   settingsStore, imageStore,             settings.js / imageStore.js
 *   captainStore?,                         local group profiles (captainModel.js)
 *   botFeed?,                              optional read-only task project metadata
 *   backdropRenderer?,                     backdropRenderer.js (canvas dither; omitted in jsdom tests)
 *   homeFeed?,                             homeData.js createHomeFeed (home widget data, read-only)
 *   tasksFeed?, calendarFeed?,             thread details widgets (draftDetails.js)
 *   assistantGroup?,                       personal.js ASSISTANT_GROUP (omitted in most tests)
 *   assetUrl(path) -> string,              chrome.runtime.getURL in the extension
 *   prepareImage?(file, limits) -> record, defaults to prepareImageFile
 *   isAlive?() -> boolean, throttleMs?,
 * }
 */
export function createT3Plus(deps) {
  const { win, doc, settingsStore, imageStore, assetUrl } = deps;
  const prepareImage = deps.prepareImage ?? prepareImageFile;
  const assistantGroup = deps.assistantGroup ?? null;

  const state = {
    settings: defaultSettings(),
    image: null,
    imageUrl: null,
    message: "",
    botFeed: null,
    homeFeed: null,
    /** Desktop app: { made, running } when T3 Code is newer than this copy (desktop/staleNotice.js). */
    staleCopy: null,
  };
  let objectUrl = null;
  let objectUrlFor = null;
  let warnedOrphans = false;
  // Whether the last check saw the new-thread page's centered composer.
  let heroShown = false;
  let lastScan = null;
  const unsubscribers = [];
  /** For storage writes and reloads nothing waits on: the failure is logged and the page keeps its current state. */
  const warnStorage = (error) => win.console?.warn?.("Lipp Code: could not read or write extension storage", error);

  function resolveImageUrl() {
    const { imageSource } = state.settings.composerGradient;
    if (imageSource === "upload" && state.image) {
      if (objectUrlFor !== state.image.dataUrl) {
        if (objectUrl) win.URL.revokeObjectURL(objectUrl);
        objectUrl = win.URL.createObjectURL(dataUrlToBlob(state.image.dataUrl));
        objectUrlFor = state.image.dataUrl;
      }
      return objectUrl;
    }
    return assetUrl(WALLPAPERS.find(({ id }) => id === imageSource)?.path ?? SAMPLE_IMAGE_PATH);
  }

  // Only build the settings preview while the panel is mounted.
  let panelStale = true;
  function renderPanel() {
    panelStale = false;
    panel.update(state);
  }

  function render() {
    const style = themeOf(state.settings);
    const enabled = state.settings.composerGradient.enabled;
    state.settings = withTheme(state.settings, style);
    state.settings.composerGradient.enabled = enabled;
    const root = doc.documentElement;
    if (root.dataset.lippStyle !== style) root.dataset.lippStyle = style;
    if (!root.style.getPropertyValue("--lipp-rain")) root.style.setProperty("--lipp-rain", rainTile());
    state.imageUrl = resolveImageUrl();
    applyComposerTheme(doc, computeComposerTheme(state.settings, state.imageUrl));
    syncUiAccent();
    if (panel.element.isConnected) renderPanel();
    else panelStale = true;
    watcher.schedule();
  }

  function findThreadRow(key) {
    return lastScan?.threads.find((t) => t.key === key && t.row.isConnected)?.row ?? null;
  }

  // Follow a task link through T3 when its row is mounted.
  function openThread(key) {
    const row = findThreadRow(key);
    if (row) {
      row.click();
      return true;
    }
    routerNavigate(win, threadPath(key));
    return true;
  }

  /** The picture behind the page: an upload's own data, or a bundled wallpaper's address. */
  const backdropImage = () => (state.settings.composerGradient.imageSource === "upload" && state.image ? state.image.dataUrl : state.imageUrl);

  // The send button, the Activity cells and dither-code's switches take the theme's color (uiAccent.js).
  // The glow in "Theme" color is T3's primary already, so T3's own colors stay.
  let uiAccentKey = "";
  function paintUiAccent(colors) {
    const root = doc.documentElement;
    root.toggleAttribute(T3PLUS.uiAccentAttr, Boolean(colors));
    for (const [name, value] of [["--t3plus-ui", colors?.color], ["--t3plus-ui-foreground", colors?.foreground]]) {
      if (value) root.style.setProperty(name, value);
      else root.style.removeProperty(name);
    }
  }
  function syncUiAccent() {
    const g = state.settings.composerGradient;
    const { mode } = computeComposerTheme(state.settings, state.imageUrl);
    const dark = doc.documentElement.classList.contains("dark");
    const src = mode === "image" ? backdropImage() : null;
    const own = mode === "half-circle" ? parseHex(g.accent) : null;
    const key = !g.matchColors ? "" : src ? `${dark}|${src.length}:${src.slice(-96)}` : own ? `${dark}|${g.accent}` : "";
    if (key === uiAccentKey) return;
    uiAccentKey = key;
    if (!key) paintUiAccent(null);
    else if (own) paintUiAccent(uiColors(own, dark));
    else {
      Promise.resolve(deps.backdropRenderer?.imageColor?.(src)).catch(() => null).then((rgb) => {
        if (uiAccentKey === key) paintUiAccent(rgb ? uiColors(rgb, dark) : null);
      });
    }
  }

  /** Feeds the canvas dither renderer: the conversation pane, or the Settings preview on the Appearance page. */
  function syncDither() {
    const renderer = deps.backdropRenderer;
    if (!renderer) return;
    const g = state.settings.composerGradient;
    const theme = computeComposerTheme(state.settings, state.imageUrl);
    const pane = doc.querySelector(T3_SELECTORS.conversationArea) ?? doc.querySelector(`[${T3PLUS.backdropHostAttr}]`);
    const preview = panel.element.isConnected ? panel.element.querySelector(".t3plus-preview-pane") : null;
    const anchor = Number.parseFloat(doc.documentElement.style.getPropertyValue("--t3plus-composer-x"));
    // On the new-thread page the composer floats mid-pane: center the glow on it.
    let cy = null;
    const hero = findHero();
    if (pane && hero) {
      const card = hero.overlay.querySelector(T3_SELECTORS.composerSurface) ?? hero.stack;
      const p = pane.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      if (p.height > 0 && c.height > 0) cy = Math.max(0, Math.min(1.2, (c.top + c.height * 0.9 - p.top) / p.height));
    }
    renderer.update({
      mode: g.dither ? theme.mode : null,
      settings: state.settings,
      imageSrc: backdropImage(),
      host: pane ?? preview,
      cx: pane && Number.isFinite(anchor) ? anchor / 100 : 0.5,
      cy,
      wide: Boolean(pane && hero),
    });
  }

  /** T3's draft hero: the composer overlay fills the pane instead of docking at the bottom. */
  function findHero() {
    const overlay = doc.querySelector(T3_SELECTORS.composerOverlay);
    if (!overlay || !T3_SELECTORS.heroOverlayClasses.some((c) => overlay.classList.contains(c))) return null;
    const stack = overlay.querySelector(T3_SELECTORS.composerStack);
    return stack ? { overlay, stack } : null;
  }

  // The new-thread layout variables sit on the element that reads them: the hero
  // top on T3's composer overlay (its padding), the width and height on the home
  // cards. content.css registers them as non-inherited, so a change restyles that
  // one element, not the ~1,500 nodes under it. On <html> every change restyled
  // the whole page; they change as the page settles and with the window size.
  const HERO_VARS = ["--t3plus-hero-top"];
  function clearHeroOverlays(keep = null) {
    for (const el of doc.querySelectorAll(`[${T3PLUS.heroAttr}]`)) {
      if (el === keep) continue;
      el.removeAttribute(T3PLUS.heroAttr);
      for (const name of HERO_VARS) el.style.removeProperty(name);
    }
  }

  function syncHome() {
    // Without a feed (FEED_BASE) the cards would wait for one forever.
    const hero = deps.homeFeed && state.settings.home.widgets ? findHero() : null;
    if (!hero) {
      if (home.element.isConnected) home.element.remove();
      doc.documentElement.removeAttribute(T3PLUS.homeAttr);
      clearHeroOverlays();
      return;
    }
    if (home.element.parentElement !== hero.stack) hero.stack.append(home.element);
    if (!doc.documentElement.hasAttribute(T3PLUS.homeAttr)) doc.documentElement.setAttribute(T3PLUS.homeAttr, "");
    clearHeroOverlays(hero.overlay);
    if (!hero.overlay.hasAttribute(T3PLUS.heroAttr)) hero.overlay.setAttribute(T3PLUS.heroAttr, "");
    const setHeroVar = (name, value, el = hero.overlay) => {
      if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
    };
    const pane = doc.querySelector(T3_SELECTORS.conversationArea) ?? hero.overlay;
    const p = pane.getBoundingClientRect();
    const s = hero.stack.getBoundingClientRect();
    // Every read that does not depend on the card width comes before the first write,
    // so the check forces one layout, not three.
    const overlayHeight = hero.overlay.clientHeight;
    const above = hero.stack.querySelector(":scope > .absolute.bottom-full")?.offsetHeight ?? 84;
    if (p.width > 0) {
      // Centered on the composer (T3 shifts it when the details card is open), but
      // never wider than the room on its narrower side, so it stays inside the pane.
      const center = s.left + s.width / 2;
      const room = 2 * Math.min(center - p.left, p.left + p.width - center) - 48;
      setHeroVar("--t3plus-home-width", `${Math.round(Math.max(0, Math.min(s.width, room)))}px`, home.element);
    }
    // Place the whole hero block (headline, composer, widgets) just above the
    // pane's middle: 45% of the spare height above it, 55% below, so the top
    // has room and the bottom is not left empty. It scales with the screen;
    // the widgets stay clear of the bottom edge.
    if (overlayHeight > 0) {
      const free = overlayHeight - (above + s.height + 16 + home.element.scrollHeight);
      const top = Math.max(24, Math.min(free - 24, free * 0.45));
      setHeroVar("--t3plus-hero-top", `${Math.round(top + above)}px`);
    }
    if (p.height > 0) setHeroVar("--t3plus-home-max-height", `${Math.round(Math.max(160, p.top + p.height - s.top - s.height - 40))}px`, home.element);
    maybeRefreshHome();
    home.update({ feed: state.homeFeed, predictedResets: state.settings.usagePage.predictedResets });
  }

  // T3's Usage page (usagePage.js): the pool graphs inside the Limits tab's sections, and the dither theme.
  const isUsagePage = () => routePath(win) === "/usage";
  let usagePageWasShown = false;
  function syncUsagePage() {
    const onUsagePage = isUsagePage();
    // Usage controls and charts only exist on this route. Keep one pass when
    // leaving it so attributes and canvases are removed, then stay out of the
    // document-wide queries on ordinary thread and draft pages.
    if (!onUsagePage && !usagePageWasShown && !usagePage.showsPools()) return;
    usagePage.sync({ enabled: onUsagePage && state.settings.usagePage.limits, feed: state.homeFeed, graphs: Boolean(deps.homeFeed), predictedResets: state.settings.usagePage.predictedResets });
    usagePageWasShown = onUsagePage;
    if (usagePage.showsPools()) maybeRefreshHome();
  }

  // Screenshot mode: a read-only cover over T3's visible text (demoMode.js): stand-in thread
  // titles, projects, branches, machines, and message
  // text. Toggled in Settings -> dither-code or with Alt+Shift+D.
  const demo = createDemoMode(doc);
  const demoOn = () => state.settings.demo.enabled;
  const captains = deps.captainStore && createCaptains({ doc, win, store: deps.captainStore, demo: demoOn });
  let demoPrune = 0;
  function syncDemo() {
    const on = demoOn();
    doc.documentElement.toggleAttribute(T3PLUS.demoAttr, on);
    if (on) {
      demo.apply({ sidebarInner: findSidebarInner(doc) });
      if ((demoPrune += 1) % 50 === 0) demo.prune();
    } else if (demo.active) demo.restore();
  }
  function onDemoKey(event) {
    if (event.code !== "KeyD" || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    actions.setDemo(!demoOn());
  }

  // When T3's thread details show "Usage limits", dither-code replaces its rows with
  // the pool chart of the provider in the composer (Codex or Claude), the same
  // card as on the home page. On the new-thread page the section is hidden by
  // CSS, because the widgets below the composer already show both pools.
  function syncThreadDetails() {
    const card = doc.querySelector(T3_SELECTORS.threadDetailsCard);
    const section = card?.querySelector(T3_SELECTORS.threadDetailsUsage) ?? null;
    // On the new-thread page the section is hidden (usageHiddenAttr). CSS keyed
    // it on <html>'s home attribute before, and each page switch then restyled
    // every element with an aria-label (the whole sidebar).
    const onHome = doc.documentElement.hasAttribute(T3PLUS.homeAttr);
    for (const old of doc.querySelectorAll(`[${T3PLUS.usageHiddenAttr}]`)) if (old !== section || !onHome) old.removeAttribute(T3PLUS.usageHiddenAttr);
    if (section && onHome && !section.hasAttribute(T3PLUS.usageHiddenAttr)) section.setAttribute(T3PLUS.usageHiddenAttr, "");
    const picker = doc.querySelector(T3_SELECTORS.modelPicker);
    const driver = activeProvider(doc)?.driverKind;
    const kind = ["codex", "antigravity"].includes(driver) ? driver : providerKind(picker?.getAttribute("aria-label") ?? picker?.textContent);
    // Threads with their own details widgets (the Assistant's tasks and calendar) keep T3's usage
    // rows. Any other thread gets its provider's pool: in place of T3's usage rows, or at the end of
    // the details when T3 shows no usage section. Without a home feed, T3's rows stay.
    const ownWidgets = Boolean(deps.tasksFeed) && Boolean(savedAssistantThread(true));
    const host = section ?? (card ? detailsContentHost(card) : null);
    const show = Boolean(host && kind && deps.homeFeed && state.settings.home.widgets && !onHome && !ownWidgets);
    for (const old of doc.querySelectorAll(`[${T3PLUS.detailsPoolAttr}]`)) {
      if (old !== section || !show) old.removeAttribute(T3PLUS.detailsPoolAttr);
    }
    if (!show) {
      if (detailsPool.element.isConnected) detailsPool.element.remove();
      return;
    }
    if (detailsPool.element.parentElement !== host || host.lastElementChild !== detailsPool.element) host.append(detailsPool.element);
    detailsPool.element.toggleAttribute("data-standalone", host !== section);
    maybeRefreshHome();
    detailsPool.update({ feed: state.homeFeed, kind, predictedResets: state.settings.usagePage.predictedResets });
    // Leave the native limits visible until we have a chart for this account.
    const ready = Boolean(detailsPool.element.firstElementChild);
    if (detailsPool.element.hidden === ready) detailsPool.element.hidden = !ready;
    if (section && !ready) section.removeAttribute(T3PLUS.detailsPoolAttr);
    else if (section && section.getAttribute(T3PLUS.detailsPoolAttr) !== kind) section.setAttribute(T3PLUS.detailsPoolAttr, kind);
  }

  // The home feed is read only while its widgets are on screen (the new-thread
  // page, the Limits tab, or the pool card in thread details): on arrival when the copy is
  // older than one poll, every poll while they stay, and when the tab comes back.
  let homeLoading = false;
  let lastHomeFetch = -Infinity;
  const nowMs = () => win.performance?.now?.() ?? Date.now();
  const homeFeedWanted = () => Boolean(deps.homeFeed) && ((state.settings.home.widgets && Boolean(findHero() || detailsPool.element.isConnected)) || usagePage.showsPools());
  function maybeRefreshHome() {
    if (!homeLoading && (!state.homeFeed || nowMs() - lastHomeFetch > HOME_FEED_POLL_MS) && homeFeedWanted()) refreshHomeFeed();
  }
  /** Announced resets for the pools on screen (resetSignal.js). A server's feed brings its own. */
  const resetPoolKinds = () => ["codex", "claude"].filter((kind) => {
    const feed = state.homeFeed;
    if (!feed) return false;
    if (feed.readAt?.[kind]) return true; // pageUsage.js
    return kind === "codex"
      ? Boolean(feed.codex?.accounts?.some((account) => account.windows?.some((window) => window.kind === "weekly")))
      : Boolean(feed.claude?.some((account) => account.windows?.some((window) => window.kind === "weekly")));
  });
  async function askResets() {
    if (!deps.resetSignal || typeof deps.homeFeed?.record !== "function" || !state.settings.usagePage.predictedResets) return;
    const answers = await deps.resetSignal.ask(resetPoolKinds());
    if (!answers) return;
    state.homeFeed = (await deps.homeFeed.record([{ resets: answers }])) ?? state.homeFeed;
    watcher.schedule();
  }
  /** Callers check homeFeedWanted() first. */
  async function refreshHomeFeed() {
    homeLoading = true;
    lastHomeFetch = nowMs();
    try {
      const next = await deps.homeFeed.load().catch(() => null);
      if (next) state.homeFeed = next;
    } finally {
      homeLoading = false;
    }
    watcher.schedule();
    askResets().catch(warnStorage);
  }

  // An owned "dither-code" entry after Appearance in T3's Settings sidebar. Opening it
  // is a view mode (see settingsSection.js); it closes on any T3 settings link
  // or when the path changes.
  const settingsNav = createSettingsNavItem(doc, () => {
    settingsOpenAt = routePath(win);
    checkDom();
    doc.querySelector(T3_SELECTORS.settingsPageScroll)?.scrollTo?.(0, 0);
  });
  let settingsOpenAt = null;
  let openedFromHash = false;
  function onSettingsClick(event) {
    const link = event.target?.closest?.(T3_SELECTORS.settingsSectionLink);
    if (!link || link.hasAttribute(T3PLUS.ownedAttr) || settingsOpenAt === null) return;
    settingsOpenAt = null;
    syncSettingsSection();
  }
  function syncSettingsSection() {
    const path = routePath(win);
    if (settingsOpenAt !== null && settingsOpenAt !== path) settingsOpenAt = null;
    const anchor = SETTINGS_ROUTE.test(path) ? findSettingsNavAnchor(doc) : null;
    // Opened from the toolbar icon (…/settings/appearance#t3plus): show dither-code once.
    if (anchor && !openedFromHash && routeAnchor(win) === "#t3plus") {
      openedFromHash = true;
      settingsOpenAt = path;
    }
    let container = null;
    if (anchor) {
      settingsNav.mount(anchor);
      if (settingsOpenAt !== null) container = findSettingsPage(doc);
    } else {
      if (settingsNav.element.isConnected) settingsNav.element.remove();
      settingsOpenAt = null;
      // Older T3 without the settings nav hook: the panel stays under Appearance.
      container = findAppearanceContainer(doc, path);
    }
    const open = Boolean(anchor && container);
    settingsNav.setActive(open);
    doc.documentElement.toggleAttribute(T3PLUS.settingsAttr, open);
    if (container) {
      ensurePanelMounted(container, panel.element);
      if (panelStale) renderPanel();
    } else if (panel.element.isConnected) panel.element.remove();
  }

  function checkDom() {
    // After the extension reloads, this old copy loses its chrome APIs. Bow out
    // so it does not fight the fresh copy over the panel.
    if (deps.isAlive && !deps.isAlive()) {
      api.stop();
      return;
    }
    heroShown = Boolean(findHero());
    syncSettingsSection();
    const result = syncComposerSurfaces(doc, state.settings.glass.enabled);
    syncGlassMaterial(doc, win);
    syncBackdropHosts(doc, state.settings.composerGradient.enabled);
    if (result.orphanEditors > 0 && !warnedOrphans) {
      warnedOrphans = true;
      win.console?.warn?.("Lipp Code: found a composer editor without T3's surface/body hooks. Update src/config.js selectors.");
    }
    if (deps.tasksFeed) {
      // Task details may read a thread's status without decorating its row.
      const inner = findSidebarInner(doc);
      lastScan = inner ? scanSidebar(inner) : null;
    }
    syncHome();
    syncThreadDetails();
    floatingPreview.sync();
    draftDetails.sync();
    syncUsagePage();
    if (isUsagePage() && state.settings.usagePage.charts) {
      usageDither.sync();
      usageDitherWasShown = true;
    } else if (usageDitherWasShown) {
      usageDither.clear();
      usageDitherWasShown = false;
    }
    usageReader?.sync(isUsagePage());
    captains?.sync();
    syncDemo();
    // Last: the glow is measured from the composer, which the steps above can
    // move (the home widgets lay the new-thread hero out top-down, and the
    // details card shifts it sideways). Measuring first placed the glow where
    // the composer was a moment before, then moved it on the next check.
    syncBackdropAnchor(doc);
    syncDither();
    syncUiAccent(); // T3's light and dark switch
  }

  // Preview changes (slider drags, color picking) repaint without writing storage.
  function preview(update) {
    state.settings = update(state.settings);
    render();
  }
  const gradient = (patch) => (s) => ({ ...s, composerGradient: { ...s.composerGradient, ...patch } });
  const glass = (patch) => (s) => ({ ...s, glass: { ...s.glass, ...patch } });

  // Saves run one at a time and always write the latest local state, so quick
  // successive changes (toggle, then mode) cannot overwrite each other. A
  // failed save is logged; callers that await persist() still see it reject.
  let saveQueue = Promise.resolve();
  let pendingSaves = 0;
  function persist(update, message = "") {
    preview(update);
    pendingSaves += 1;
    saveQueue = saveQueue
      .catch(() => {}) // an earlier failed save (already logged) does not stop this one
      .then(() => settingsStore.save(state.settings))
      .finally(() => {
        pendingSaves -= 1;
      })
      .then(() => {
        state.message = message;
        render();
      });
    saveQueue.catch(warnStorage);
    return saveQueue;
  }

  const actions = {
    openCaptains: () => captains?.directory(),
    setEnabled: (enabled) => persist(gradient({ enabled })),
    setMode: (mode) => persist(gradient({ mode })),
    previewAccent: (accent) => preview(gradient({ accent })),
    setAccent: (accent) => persist(gradient({ accent })),
    previewIntensity: (intensity) => preview(gradient({ intensity })),
    setIntensity: (intensity) => persist(gradient({ intensity })),
    setDither: (dither) => persist(gradient({ dither })),
    /** A ready-made theme (themes.js), or "own": the look one made before picking one. */
    setTheme: (id) => persist((s) => withTheme(s, id)),
    setMatchColors: (matchColors) => persist(gradient({ matchColors })),
    setDitherSize: (ditherSize) => persist(gradient({ ditherSize })),
    setDitherStyle: (ditherStyle) => persist(gradient({ ditherStyle })),
    setLook: (look) => persist(gradient(look === "smooth" ? { dither: false } : { dither: true, ditherStyle: look })),
    setImageSource: (imageSource) => {
      if (!IMAGE_SOURCES.includes(imageSource) || (imageSource === "upload" && !state.image)) return;
      return persist(gradient({ imageSource }));
    },
    setGlass: (enabled) => persist(glass({ enabled })),
    previewGlassStrength: (strength) => preview(glass({ strength })),
    setGlassStrength: (strength) => persist(glass({ strength })),
    setHomeWidgets: (on) => persist((s) => ({ ...s, home: { ...s.home, widgets: on } })),
    dismissStaleNotice: async () => {
      const dismissed = state.staleCopy;
      state.staleCopy = null;
      render();
      if (dismissed) await deps.staleNotice.dismiss(dismissed).catch(warnStorage);
    },
    /** @param {"limits" | "charts"} part */
    setUsagePage: (part, on) => persist((s) => ({ ...s, usagePage: { ...s.usagePage, [part]: on } })),
    setDemo: (on) => persist((s) => ({ ...s, demo: { ...s.demo, enabled: on } })),
    async chooseImage(file) {
      state.message = "Preparing image…";
      render();
      try {
        const record = await prepareImage(file);
        state.image = await imageStore.save(record);
        await persist(gradient({ imageSource: "upload" }), `Saved ${state.image.name} in this browser.`);
      } catch (error) {
        state.message = error instanceof Error ? error.message : "Could not use that image.";
        render();
      }
    },
    async removeImage() {
      await imageStore.remove();
      state.image = null;
      await persist(gradient(state.settings.composerGradient.imageSource === "upload" ? { imageSource: "sample" } : {}), "Removed the uploaded image.");
    },
    async exportSettings() {
      if (!deps.backup) return;
      try {
        const data = await deps.backup.export();
        const blob = new win.Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = win.URL.createObjectURL(blob);
        const link = doc.createElement("a");
        link.href = url;
        link.download = `lipp-code-settings-${new Date().toISOString().slice(0, 10)}.json`;
        doc.body.append(link);
        link.click();
        link.remove();
        win.setTimeout(() => win.URL.revokeObjectURL(url), 5000);
        state.message = "Exported your Lipp Code settings.";
      } catch (error) {
        state.message = error instanceof Error ? error.message : "Could not export.";
      }
      render();
    },
    async importSettings(file) {
      if (!deps.backup) return;
      try {
        const keys = await deps.backup.import(JSON.parse(await file.text()));
        // The stores follow storage changes, so every open T3 tab updates by itself.
        state.message = `Restored ${keys.length} saved setting${keys.length === 1 ? "" : "s"} from ${file.name}.`;
      } catch (error) {
        state.message = error instanceof SyntaxError ? "That file is not valid JSON." : error instanceof Error ? error.message : "Could not import.";
      }
      render();
    },
    async reset() {
      await saveQueue.catch(() => {}); // wait for pending saves; a failure was already logged
      state.settings = await settingsStore.reset();
      state.message = "Lipp Code appearance reset.";
      render();
    },
  };

  function savedAssistantThread(withRoutines) {
    const key = threadKeyFromPath(routePath(win));
    if (!key || !assistantGroup?.projectId) return null;
    const environmentId = state.botFeed?.environmentId;
    if (environmentId && !key.startsWith(`${environmentId}:`)) return null;
    const id = threadIdFromKey(key);
    const entry = state.botFeed?.threads?.get(id) ?? (withRoutines ? state.botFeed?.entries?.get(id) : null) ?? null;
    return entry?.projectId === assistantGroup.projectId
      ? { environmentId: environmentId ?? key.slice(0, key.indexOf(":")), threadId: id }
      : null;
  }
  const panel = createAppearancePanel(doc, actions, { assetUrl, drawTheme: deps.backdropRenderer?.themeArt });
  const openUsage = () => {
    usageReader?.wantLimits();
    routerNavigate(win, "/usage");
  };
  const codexReader = deps.homeFeed?.codexReader;
  const home = createHomeView(doc, { openUsage, codexReader });
  const usagePage = createUsagePage(doc);
  const detailsPool = createHomeView(doc, { variant: "pool", openUsage, codexReader });
  const draftDetails = createDraftDetails({
    win, doc, now: nowMs, schedule: () => watcher.schedule(),
    feeds: { tasks: deps.tasksFeed, calendar: deps.calendarFeed },
    assistant: { projectId: assistantGroup?.projectId, environmentId: () => state.botFeed?.environmentId },
    // Saved one-off threads of the Assistant's project: the widgets show there.
    savedAssistant: () => savedAssistantThread(false),
    homeRect: () => (home.element.isConnected ? home.element.getBoundingClientRect() : null),
    // A task's agent thread lives in the Assistant's environment.
    openThread: (threadId) => {
      const environmentId = state.botFeed?.environmentId;
      if (environmentId) openThread(`${environmentId}:${threadId}`);
    },
    threadStatus: (threadId) => {
      const environmentId = state.botFeed?.environmentId;
      const thread = environmentId ? lastScan?.threads.find((t) => t.key === `${environmentId}:${threadId}`) : null;
      if (!thread) return null;
      const status = parseRowStatus(thread.ariaLabel, thread.title);
      return status === "attention" ? requestKind(thread) ?? status : status;
    },
    // floatingPreview syncs first in checkDom, so its strip is measured.
    previewDock: (card) => floatingPreview.dockLimit(card),
  });
  const usageDither = createUsageDither(doc);
  // Without a server feed, T3's own Usage page is where the graphs' numbers come from.
  const usageReader = deps.homeFeed?.record ? createUsageReader({
    win,
    doc,
    store: deps.homeFeed,
    onFeed: (feed) => {
      if (!feed) return;
      state.homeFeed = feed;
      watcher.schedule();
    },
    hold: (work) => (state.settings.usagePage.charts ? usageDither.hold(work) : work()),
  }) : null;
  let usageDitherWasShown = false;
  const floatingPreview = createFloatingPreview({ win, doc });

  // Streaming chat text lands inside T3's message list, which holds nothing
  // dither-code decorates or measures: those mutations never schedule a check.
  let timeline = null;
  let timelineLookup = -Infinity;
  const isNoise = (node, record) => {
    if (record?.type === "attributes" && GROUP_ATTRIBUTES.includes(record.attributeName)) {
      return !node.matches?.(T3_SELECTORS.sidebarRow);
    }
    // Only the composer overlay needs class change notifications.
    if (record?.type === "attributes" && record.attributeName === "class") return !node.matches?.(T3_SELECTORS.composerOverlay);
    if (demoOn()) return false; // screenshot mode covers message text too
    if (!timeline?.isConnected) {
      // Look it up again at most every 250 ms (pages without a chat have none).
      const t = win.performance?.now?.() ?? Date.now();
      if (t - timelineLookup < 250) return false;
      timelineLookup = t;
      timeline = doc.querySelector(T3_SELECTORS.messageList);
    }
    return Boolean(timeline && timeline !== node && timeline.contains(node));
  };
  // Switching between the new-thread page and a thread moves T3's composer
  // (a new overlay, or its hero class flipping). The glow and the home
  // cards follow in the same frame instead of after the throttle: route events
  // do not always reach the content script, and T3 may move the composer
  // after the route changes.
  // Usage limits appearing on the new-thread page are hidden before paint.
  // The pool graphs lead their Limits tab sections from the first frame, so T3's bars do not jump.
  const unmarkedUsage = `${T3_SELECTORS.threadDetailsCard} ${T3_SELECTORS.threadDetailsUsage}:not([${T3PLUS.usageHiddenAttr}])`;
  const isUrgent = () =>
    Boolean(findHero()) !== heroShown ||
    (state.settings.usagePage.limits && isUsagePage() && usagePage.needsPools()) ||
    (doc.documentElement.hasAttribute(T3PLUS.homeAttr) && Boolean(doc.querySelector(unmarkedUsage)));
  const watcher = createDomWatcher({ win, doc, check: checkDom, throttleMs: deps.throttleMs ?? DOM_CHECK_THROTTLE_MS, isNoise, isUrgent,
    attributeFilter: [...DRAFT_DETAILS_ATTRIBUTES, "class", T3_SELECTORS.detailsPanelAttr, ...(captains ? GROUP_ATTRIBUTES : [])],
  });

  let feedTimer = null;
  async function refreshBotFeed() {
    if (!deps.botFeed || !assistantGroup) return;
    const next = await deps.botFeed.load().catch(() => null);
    if (!next && state.botFeed) return;
    state.botFeed = next;
    render();
  }

  const taskMetadataWanted = () => Boolean(assistantGroup && (deps.tasksFeed || deps.calendarFeed));

  const onVisibility = () => {
    if (doc.visibilityState !== "visible") return;
    if (taskMetadataWanted()) refreshBotFeed();
    if (homeFeedWanted()) refreshHomeFeed();
    watcher.schedule();
  };

  const api = {
    state,
    panel,
    watcher,
    actions,
    async start() {
      // A copy orphaned by an extension reload may have left its UI behind.
      doc.getElementById(panel.element.id)?.remove();
      for (const old of doc.querySelectorAll(`[${T3PLUS.settingsNavAttr}]`)) old.closest("li")?.remove();
      doc.addEventListener("click", onSettingsClick, true);
      unsubscribers.push(() => doc.removeEventListener("click", onSettingsClick, true));
      doc.addEventListener("keydown", onDemoKey, true);
      unsubscribers.push(() => doc.removeEventListener("keydown", onDemoKey, true));
      const [settings, image] = await Promise.all([settingsStore.load(), imageStore.load()]);
      Object.assign(state, { settings, image });
      await captains?.start();
      unsubscribers.push(
        // Other tabs (or this one) saving keeps every open T3 tab in sync.
        settingsStore.subscribe((next) => {
          // While this tab is saving, its local state is newer than the echo.
          if (pendingSaves > 0) return;
          state.settings = next;
          render();
        }),
        imageStore.subscribe((next) => {
          state.image = next;
          render();
        }),
      );
      const materialObserver = new win.MutationObserver(() => watcher.schedule());
      materialObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "data-theme-id", "style"] });
      unsubscribers.push(() => materialObserver.disconnect());
      for (const query of ["(prefers-reduced-transparency: reduce)", "(forced-colors: active)"]) {
        const media = win.matchMedia?.(query);
        const onMaterialPreference = () => watcher.schedule();
        media?.addEventListener?.("change", onMaterialPreference);
        unsubscribers.push(() => media?.removeEventListener?.("change", onMaterialPreference));
      }
      doc.addEventListener("visibilitychange", onVisibility);
      unsubscribers.push(() => doc.removeEventListener("visibilitychange", onVisibility));
      const onResize = () => watcher.schedule();
      win.addEventListener?.("resize", onResize, { passive: true });
      unsubscribers.push(() => win.removeEventListener?.("resize", onResize));
      if (deps.botFeed && taskMetadataWanted()) {
        state.botFeed = await deps.botFeed.readCache().catch(() => null);
        feedTimer = win.setInterval(() => {
          if (doc.visibilityState !== "hidden") refreshBotFeed();
        }, BOT_FEED_POLL_MS);
        unsubscribers.push(() => win.clearInterval(feedTimer));
        refreshBotFeed();
      }
      if (deps.homeFeed) {
        state.homeFeed = await deps.homeFeed.readCache().catch(() => null);
        const homeTimer = win.setInterval(() => {
          if (doc.visibilityState !== "hidden" && homeFeedWanted()) refreshHomeFeed();
        }, HOME_FEED_POLL_MS);
        unsubscribers.push(() => win.clearInterval(homeTimer));
      }
      draftDetails.start();
      floatingPreview.start();
      watcher.start();
      render();
      deps.staleNotice?.read().then((stale) => {
        if (!stale) return;
        state.staleCopy = stale;
        render();
      });
    },
    stop() {
      watcher.stop();
      captains?.stop();
      floatingPreview.stop();
      for (const unsubscribe of unsubscribers.splice(0)) unsubscribe();
      panel.element.remove();
      settingsNav.element.remove();
      home.element.remove();
      home.destroy();
      usagePage.stop();
      detailsPool.element.remove();
      detailsPool.destroy();
      draftDetails.stop();
      usageReader?.stop();
      usageDither.clear();
      for (const el of doc.querySelectorAll(`[${T3PLUS.detailsPoolAttr}]`)) el.removeAttribute(T3PLUS.detailsPoolAttr);
      demo.restore();
      doc.documentElement.removeAttribute(T3PLUS.demoAttr);
      doc.documentElement.removeAttribute(T3PLUS.settingsAttr);
      doc.documentElement.removeAttribute(T3PLUS.homeAttr);
      clearHeroOverlays();
      for (const el of doc.querySelectorAll(`[${T3PLUS.usageHiddenAttr}]`)) el.removeAttribute(T3PLUS.usageHiddenAttr);
      syncComposerSurfaces(doc, false);
      clearGlassMaterial(doc);
      syncBackdropHosts(doc, false);
      delete doc.documentElement.dataset.lippStyle;
      doc.documentElement.style.removeProperty("--lipp-rain");
      deps.backdropRenderer?.clear();
      uiAccentKey = "";
      paintUiAccent(null);
      const cleared = [...Object.keys(computeComposerTheme(state.settings, null).vars), "--t3plus-composer-x"].map((name) => [name, null]);
      applyComposerTheme(doc, { mode: null, glass: false, vars: Object.fromEntries(cleared) });
      if (objectUrl) win.URL.revokeObjectURL(objectUrl);
      objectUrl = null;
      objectUrlFor = null;
    },
  };
  return api;
}
