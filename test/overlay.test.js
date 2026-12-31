import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
const css = await readFile(new URL("../src/styles/content.css", import.meta.url), "utf8");

test("settings groups use native details and mixed switches have a visible state", () => {
  assert.match(css, /\.t3plus-settings-group\s*\{[\s\S]*?margin-top:/);
  assert.match(css, /\.t3plus-settings-group\[open\]\s*>\s*\.t3plus-settings-summary::before/);
  assert.match(css, /\.t3plus-switch\[aria-checked="mixed"\]\s*\{[\s\S]*?background:/);
  assert.match(css, /\.t3plus-switch\[aria-checked="mixed"\] \.t3plus-switch-thumb\s*\{[\s\S]*?transform:/);
});
