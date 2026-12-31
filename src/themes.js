// Keep the existing settings format so imported profiles and backups remain usable.
export const THEMES = Object.freeze([
  { id: "oled", label: "OLED", accent: "#a5b4fc", glass: 0 },
  { id: "glass", label: "Glass", accent: "#87d9ff", glass: 78 },
  { id: "dither", label: "Dither", accent: "#64eca2", glass: 24 },
]);

export function themeOf(settings) {
  return THEMES.find((t) => t.accent === settings.composerGradient.accent)?.id ?? "oled";
}

export function withTheme(settings, id) {
  const theme = THEMES.find((t) => t.id === id);
  if (!theme) return settings;
  return {
    ...settings,
    composerGradient: { ...settings.composerGradient, mode: "half-circle", enabled: true,
      accent: theme.accent, dither: false, intensity: 0 },
    glass: { ...settings.glass, enabled: theme.glass > 0, strength: theme.glass },
  };
}

// Deterministic pixel glyphs. A single repeating tile requires no animation or font.
export function rainTile() {
  let seed = 391;
  const random = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  const paths = [];
  for (let x = 0; x < 144; x += 12) {
    const start = Math.floor(random() * 336);
    for (let row = 0; row < 18; row++) {
      const y = (start + 14 * row) % 336;
      let d = "";
      for (let j = 0; j < 5; j++) {
        for (let i = 0; i < 4; i++) {
          if (random() < 0.44) d += `M${x + i * 2} ${y + j * 2}h2v2h-2z`;
        }
      }
      paths.push(`<path opacity="${(row === 17 ? 0.66 : 0.34 * row / 17).toFixed(2)}" d="${d}"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="336" fill="#51ffa1">${paths.join("")}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
