import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const layoutSource = readFileSync("app/layout.tsx", "utf8");
const navSource = readFileSync("app/dashboard/dashboard-nav.tsx", "utf8");
const themeSource = readFileSync(
  "app/dashboard/settings/theme-selector.tsx",
  "utf8",
);
const cssSource = readFileSync("app/globals.css", "utf8");

test("TRUXERA Light is the default while saved theme selections remain valid", () => {
  assert.ok(themeSource.includes('const DEFAULT_THEME_ID: ThemeId = "light"'));
  assert.ok(themeSource.includes("return DEFAULT_THEME_ID"));
  assert.ok(themeSource.includes("(stored as ThemeId)"));

  const lightIndex = themeSource.indexOf('id: "light"');
  const darkIndex = themeSource.indexOf('id: "dark"', lightIndex);
  const lightTheme = themeSource.slice(lightIndex, darkIndex);
  assert.ok(lightTheme.includes("isDefault: true"));

  const purpleIndex = themeSource.indexOf('id: "purple"');
  const terminalIndex = themeSource.indexOf('id: "terminal"', purpleIndex);
  const purpleTheme = themeSource.slice(purpleIndex, terminalIndex);
  assert.ok(purpleTheme.includes("isDefault: false"));

  assert.ok(layoutSource.includes('data-theme="light"'));
  assert.ok(layoutSource.includes('t:"light";}catch(e){document.documentElement.dataset.theme="light";'));
  assert.ok(navSource.includes('dataset.theme || "light"'));
});

test("all existing theme IDs remain, and V3 glass resolves through light theme tokens", () => {
  const themeIds = [...themeSource.matchAll(/^\s+id: "([^"]+)",/gm)].map(
    (match) => match[1],
  );
  assert.deepEqual(themeIds, ["light", "dark", "binance", "purple", "terminal"]);

  const lightIndex = cssSource.indexOf('[data-theme="light"]');
  const darkIndex = cssSource.indexOf('[data-theme="dark"]', lightIndex);
  const lightTheme = cssSource.slice(lightIndex, darkIndex);
  assert.ok(lightTheme.includes("--app-bg: #f7f9fc"));
  assert.ok(lightTheme.includes("--surface: #ffffff"));
  assert.ok(lightTheme.includes("--glass-bg: rgb(255 255 255 / 0.72)"));

  const v3Index = cssSource.indexOf("TRUXERA Dashboard V3");
  const v3Tokens = cssSource.slice(v3Index);
  assert.ok(v3Tokens.includes("--v3-glass-bg: var(--glass-bg)"));
  assert.ok(v3Tokens.includes("--v3-glass-bg-strong: var(--glass-bg-strong)"));
  assert.ok(v3Tokens.includes("--v3-surface-solid: var(--surface)"));
  assert.ok(v3Tokens.includes("--v3-card-bg: var(--surface-2)"));
});
