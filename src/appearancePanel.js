import {
  APPEARANCE_ROUTE,
  T3_SELECTORS,
  T3PLUS,
} from "./config.js";
import { createBuilder, setText, syncAttr, uniqueId as id } from "./dom.js";
import { REBUILD_COMMAND } from "./desktop/command.js";
import { THEMES, themeOf } from "./themes.js";
import { isDesktopApp } from "./route.js";

/**
 * Finds where the dither-code section goes on Settings -> Appearance: the container of
 * T3's appearance sections. Returns null on any other page, or when the hooks
 * are missing, so dither-code never inserts itself somewhere unexpected.
 */
export function findAppearanceContainer(doc, pathname) {
  if (!APPEARANCE_ROUTE.test(pathname)) return null;
  let last = null;
  for (const selector of T3_SELECTORS.appearanceSections) {
    const found = doc.querySelector(selector);
    if (found) last = found;
  }
  return last?.parentElement ?? null;
}

/** Inserts or moves the panel to the end of the container. */
export function ensurePanelMounted(container, panel) {
  if (panel.parentElement !== container || container.lastElementChild !== panel) container.appendChild(panel);
}

/**
 * Builds the dither-code Appearance section once; `update(state)` syncs values in place
 * so focus and an in-progress slider drag survive re-renders.
 *
 * state: {
 *   settings, image, imageUrl, message,
 * }
 */
export function createAppearancePanel(doc, actions, { assetUrl = (path) => path, drawTheme = null } = {}) {
  const h = createBuilder(doc);
  const desktop = isDesktopApp(doc.defaultView);
  const row = ({ title, description, control, extra }) => {
    const titleId = id("row-title");
    return h("div", { class: "t3plus-row", role: "group", "aria-labelledby": titleId }, [
      h("div", { class: "t3plus-row-main" }, [
        h("div", { class: "t3plus-row-text" }, [
          h("h3", { class: "t3plus-row-title", id: titleId, text: title }),
          description ? h("p", { class: "t3plus-row-desc", text: description }) : null,
        ]),
        control ? h("div", { class: "t3plus-row-control" }, control) : null,
      ]),
      extra ?? null,
    ]);
  };
  const switchButton = (label, onToggle) => {
    const el = h("button", { type: "button", role: "switch", class: "t3plus-switch", "aria-label": label }, [
      h("span", { class: "t3plus-switch-thumb", "aria-hidden": "true" }),
    ]);
    el.addEventListener("click", () => onToggle(el.getAttribute("aria-checked") !== "true"));
    return el;
  };
  const button = (text, onClick, extraClass = "") => {
    const el = h("button", { type: "button", class: `t3plus-button ${extraClass}`.trim(), text });
    el.addEventListener("click", onClick);
    return el;
  };
  const backgroundToggle = switchButton("Background", (on) => actions.setEnabled(on));

  const themeName = id("theme");
  const themeInputs = new Map();

  const themeTile = (value, label, art) => {
    const input = h("input", { type: "radio", name: themeName, value, class: "t3plus-sr-only", "aria-label": label });
    input.addEventListener("change", () => {
      if (!input.checked) return;

      actions.setTheme(value);
    });
    themeInputs.set(value, input);
    return h("label", { class: "t3plus-theme" }, [input, art, h("span", { class: "t3plus-theme-label", text: label })]);
  };
  const themeRow = row({
    title: "Theme",
    description: "Pure black, frosted glass or static digital rain.",
    extra: h("div", { class: "t3plus-themes", role: "radiogroup", "aria-label": "Theme" }, [
      ...THEMES.map(({ id, label }) => themeTile(id, label,
        h("span", { class: "t3plus-theme-art", "data-lipp-style": id, "aria-hidden": "true" }))),

    ]),
  });

  const resetButton = button("Reset", () => actions.reset(), "t3plus-button-ghost");
  const exportButton = button("Export…", () => actions.exportSettings());
  const importFile = h("input", { type: "file", accept: "application/json,.json", class: "t3plus-sr-only", tabindex: "-1", "aria-hidden": "true" });
  importFile.addEventListener("change", () => {
    const file = importFile.files?.[0];
    importFile.value = "";
    if (file) actions.importSettings(file);
  });
  const importButton = button("Import…", () => importFile.click());

  // Preview the conversation and composer alongside ordinary T3 project rows.
  const previewRow = (fav, favColor, project, title, time) =>
    h("div", { class: "t3plus-preview-row" }, [
      h("div", { class: "t3plus-preview-row-top" }, [
        h("span", { class: "t3plus-preview-fav", style: `--fav:${favColor}`, text: fav }),
        h("span", { class: "t3plus-preview-project", text: project }),
        h("span", { class: "t3plus-preview-time", text: time }),
      ]),
      h("div", { class: "t3plus-preview-row-title", text: title }),
    ]);
  const preview = h("div", { class: "t3plus-preview", "aria-hidden": "true" }, [
    h("div", { class: "t3plus-preview-sidebar" }, [
      h("div", { class: "t3plus-preview-search", text: "Search" }),
      previewRow("AA", "#0e9f6e", "acme-api", "Fix login redirect", "5h"),
      previewRow("N", "#16a34a", "notes", "Weekly notes and reading list", "58m"),
    ]),
    h("div", { class: "t3plus-preview-pane" }, [
      h("div", { class: "t3plus-preview-header" }, [
        h("span", { class: "t3plus-preview-crumb", text: "acme-api" }),
        h("span", { class: "t3plus-preview-sep", text: "/" }),
        h("span", { text: "Fix login redirect" }),
      ]),
      h("div", { class: "t3plus-preview-thread" }, [
        h("div", { class: "t3plus-preview-user", text: "Can you make the login redirect keep the original page?" }),
        h("p", { class: "t3plus-preview-assistant", text: "Done. The original path now rides along in the state parameter and is restored after sign-in. All 48 auth tests pass." }),
      ]),
      h("div", { class: "t3plus-preview-card" }, [
        h("span", { class: "t3plus-preview-placeholder", text: "Ask anything..." }),
        h("span", { class: "t3plus-preview-toolbar" }, [
          h("span", { class: "t3plus-preview-chip" }),
          h("span", { class: "t3plus-preview-model", text: "Opus 5.5" }),
          h("span", { class: "t3plus-preview-send" }),
        ]),
      ]),
    ]),
  ]);

  const status = h("p", { class: "t3plus-status", role: "status", "aria-live": "polite" });

  const lookCard = h("div", { class: "t3plus-card" }, [
    row({
      title: "Background",
      description: "Choose a background for the conversation and composer.",
      control: backgroundToggle,
      extra: preview,
    }),
    themeRow,

    status,
  ]);

  const setUsageGraphs = (on) => {
    actions.setHomeWidgets(on);
    actions.setUsagePage("limits", on);
    actions.setUsagePage("charts", on);
  };
  const homeToggle = switchButton("Usage graphs", setUsageGraphs);
  const moreHomeToggle = switchButton("Usage widgets", (on) => actions.setHomeWidgets(on));
  const usageLimitsToggle = switchButton("Usage page limits", (on) => actions.setUsagePage("limits", on));
  const usageChartsToggle = switchButton("Usage page charts", (on) => actions.setUsagePage("charts", on));
  const predictedResetsToggle = switchButton("Predicted resets", (on) => actions.setUsagePage("predictedResets", on));
  const matchToggle = switchButton("Match colors", (on) => actions.setMatchColors(on));
  const demoToggle = switchButton("Screenshot mode", (on) => actions.setDemo(on));
  const captainButton = button("Gerenciar", () => actions.openCaptains());
  const showCard = h("div", { class: "t3plus-card" }, [
    row({ title: "Capitães", description: "Alterne entre a grade de capitães e a visão original. Use o botão direito em um chat do grupo para definir o capitão.", control: captainButton }),
    row({ title: "Usage graphs", description: "Limits, activity and spend, on the new-thread and Usage pages.", control: homeToggle }),
    row({ title: "Screenshot mode", description: "Made-up names for screenshots. Usage numbers stay real. Alt+Shift+D.", control: demoToggle }),
  ]);

  const moreOptions = h("details", { class: "t3plus-settings-group" }, [
    h("summary", { class: "t3plus-settings-summary", text: "More options" }),
    h("div", { class: "t3plus-card" }, [
      row({ title: "Match colors", description: "The send button, Activity and switches take the theme's color.", control: matchToggle }),
      row({ title: "Usage widgets", description: "Show graphs under the new-thread composer.", control: moreHomeToggle }),
      row({ title: "Usage page limits", description: "Show provider limits on the Usage page.", control: usageLimitsToggle }),
      row({ title: "Usage page charts", description: "Show pixel charts on the Usage page.", control: usageChartsToggle }),
      row({ title: "Predicted resets", description: "Mark announced Codex and Claude resets on the graphs. Asks public reset trackers.", control: predictedResetsToggle }),
      row({ title: "Backup", description: desktop
        ? "Settings stay in this app. To bring them over from the browser extension, export a file there and import it here."
        : "Export your settings to a local backup or restore a previous backup.", control: [exportButton, importButton, importFile] }),
      row({ title: "Reset", description: "Restore OLED and the default appearance settings.", control: resetButton }),
    ]),
  ]);

  // Desktop only: T3 Code was updated after this copy was made (src/desktop/staleNotice.js).
  const staleText = h("p", { class: "t3plus-row-desc" });
  const staleDismiss = h("button", { type: "button", class: "t3plus-button", text: "Dismiss" });
  staleDismiss.addEventListener("click", () => actions.dismissStaleNotice());
  const staleNotice = h("div", { class: "t3plus-stale" }, [
    h("div", { class: "t3plus-stale-main" }, [staleText, h("code", { class: "t3plus-stale-command", text: REBUILD_COMMAND })]), staleDismiss,
  ]);

  const titleId = id("title");
  const section = h("section", { id: T3PLUS.panelId, class: "t3plus-section", "aria-labelledby": titleId }, [
    h("div", { class: "t3plus-section-header" }, [
      h("h2", { class: "t3plus-section-title", id: titleId }, ["Lipp Code", h("span", { class: "t3plus-badge", text: desktop ? "Desktop" : "Extension" })]),
    ]),
    h("h3", { class: "t3plus-subsection-title", text: "Look" }),
    lookCard,
    h("h3", { class: "t3plus-subsection-title", text: "Show" }),
    showCard,
    moreOptions,
  ]);

  // Segments and wallpapers show their checked and keyboard-focused state
  // from attributes on the label. CSS read the radio with :has(input:checked)
  // before, and any :has() in dither-code's sheet made Chrome restyle more of T3.
  const CHOICES = ".t3plus-segment, .t3plus-wallpaper, .t3plus-theme";
  const syncChoices = () => {
    for (const label of section.querySelectorAll(CHOICES)) syncAttr(label, "data-checked", label.querySelector("input")?.checked ? "" : null);
  };
  section.addEventListener("change", syncChoices);
  section.addEventListener("focusin", (event) => {
    const label = event.target.closest?.(CHOICES);
    if (label) syncAttr(label, "data-focus-visible", event.target.matches?.(":focus-visible") ? "" : null);
  });
  section.addEventListener("focusout", (event) => event.target.closest?.(CHOICES)?.removeAttribute("data-focus-visible"));

  /** Keep the selected tile and miniature in sync. */
  let shown = null; // the settings on screen
  function syncThemes() {
    if (!shown) return;
    const current = themeOf(shown);
    for (const [value, input] of themeInputs) input.checked = value === current;
    preview.dataset.lippStyle = current;

  }

  function update(state) {
    const { settings, message } = state;
    shown = settings;
    syncThemes();

    if (!state.staleCopy) staleNotice.remove();
    else if (!staleNotice.isConnected) lookCard.before(staleNotice);
    if (state.staleCopy) setText(staleText, `T3 Code is now ${state.staleCopy.running}, but this copy was made from ${state.staleCopy.made}. Rebuild Lipp Code from the fork directory in PowerShell 7 or cmd.`);
    const g = settings.composerGradient;
    backgroundToggle.setAttribute("aria-checked", String(g.enabled));

    matchToggle.setAttribute("aria-checked", String(g.matchColors));

    preview.dataset.backdrop = g.enabled ? g.mode : "off";
    preview.dataset.glass = String(settings.glass.enabled);
    setText(status, message);

    const usageValues = [settings.home.widgets, settings.usagePage.limits, settings.usagePage.charts];
    const usageAll = usageValues.every(Boolean);
    const usageNone = usageValues.every((value) => !value);
    const usageState = usageAll ? "true" : usageNone ? "false" : "mixed";
    homeToggle.setAttribute("aria-checked", usageState);
    moreHomeToggle.setAttribute("aria-checked", String(settings.home.widgets));
    usageLimitsToggle.setAttribute("aria-checked", String(settings.usagePage.limits));
    usageChartsToggle.setAttribute("aria-checked", String(settings.usagePage.charts));
    predictedResetsToggle.setAttribute("aria-checked", String(settings.usagePage.predictedResets));
    demoToggle.setAttribute("aria-checked", String(settings.demo.enabled));
    captainButton.disabled = settings.demo.enabled;
    captainButton.title = settings.demo.enabled ? "Desative o modo de captura para gerenciar capitães" : "Gerenciar capitães";
    syncChoices();
  }

  return { element: section, update };
}
