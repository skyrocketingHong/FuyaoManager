import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import * as root from "../src/index";
import { defineSkins, skinDefinition } from "../src/theme/skins";
import { controlFamilies } from "../src/theme/families";

it("keeps test palettes outside the production allowlist", () => {
  const base = skinDefinition("standard");
  const { id, ...defaults } = base;
  const resolve = defineSkins([id, "fixture"] as const, {
    standard: defaults, "liquid-glass": skinDefinition("liquid-glass"), "navy-tech": skinDefinition("navy-tech"), fixture: { ...defaults, name: "测试", fixedMode: "light" },
  });
  expect(resolve("fixture").fixedMode).toBe("light");
  expect(skinDefinition("fixture").id).toBe(id);
  expect(root.moduleThemeVariables("light", { "--ui-skin": "fixture", "--primary": "url(test)", "--ui-effects": "enhanced" }))
    .toEqual(root.platformThemeVariables("light"));
});

it("registers every public visual export once and prohibits private skin dependencies", () => {
  const names = Object.values(controlFamilies).flatMap(group => [...group.controls] as string[]);
  expect(new Set(names).size).toBe(names.length);
  const infrastructure = new Set(["App", "ConfigProvider", "PlatformTheme", "SkinScope", "CalendarI18nProvider",
    "PageHeaderProvider", "UiDefaultsProvider", "LoadMoreLabelsContext", "TableMotionScopeContext", "DEFAULT_PLATFORM_ACCENT"]);
  const exported = Object.keys(root).filter(name => /^[A-Z]/.test(name) && !infrastructure.has(name));
  expect(names.sort()).toEqual([...exported, "PlatformChart"].sort());
  for (const path of readdirSync("src", { recursive: true, encoding: "utf8" })) {
    if (path.startsWith("theme/") || !/\.(tsx?|css)$/.test(path)) continue;
    const code = readFileSync("src/" + path, "utf8");
    expect(code, path).not.toMatch(/navy-tech|liquid-glass|--(?:lg|tech)-|theme\/skins\/[^/]+\/(?!surfaces\.css)/);
  }
});
