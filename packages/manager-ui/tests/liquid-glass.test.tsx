import { describe, it, expect, vi } from "vitest";
import { render, fireEvent, waitFor } from "@testing-library/react";
import {
  GlassSettings,
  SkinScope,
  glassNames,
  glassBounds,
  glassVariables,
  moduleThemeVariables,
  normalizeGlass,
  platformThemeVariables,
  readGlass,
} from "../src/index";
import { glassPreset } from "../src/theme/skins/liquid-glass/profile";
import { glassLabels } from "../src/theme/skins/liquid-glass/labels";
import { motionNames } from "../src/motion/motionTokens";

describe("Liquid Glass", () => {
  it("round trips bounded settings and rejects invalid tuples and colors", () => {
    const custom = normalizeGlass({
      light: { tint: 0xabc123, thin: 40, dense: 13 },
      dark: { blur: 39 },
      scene: { wallpaper: 5 },
    });
    expect(custom.light.dense).toBe(40);
    for (const mode of ["light", "dark"] as const) {
      const vars = platformThemeVariables(mode, "#000000", "liquid-glass", null, "enhanced", custom);
      expect(Object.keys(vars).length + motionNames.length).toBeLessThanOrEqual(64);
      expect(moduleThemeVariables(mode, vars)).toEqual(vars);
      expect(readGlass(vars)).toEqual(custom);
      expect(Object.values(glassVariables(custom)).every((v) => v.length <= 128)).toBe(true);
      for (const group of Object.values(glassBounds)) {
        for (const name of Object.keys(group)) expect(Object.hasOwn(glassLabels, name)).toBe(true);
      }
      const corrupt = { ...vars, [glassNames[0]]: "url(bad)", [glassNames[1]]: "1".repeat(129) };
      expect(readGlass(corrupt).dark).toEqual(normalizeGlass().dark);
      expect(readGlass(corrupt).light).toEqual(normalizeGlass().light);
      expect(moduleThemeVariables(mode, { ...corrupt, "--ui-skin": "standard" })).not.toHaveProperty(glassNames[0]);
    }
    expect(glassPreset(2, custom)).toMatchObject({
      scene: custom.scene,
      light: { tint: custom.light.tint },
      optics: { lens: 0 },
    });
  });
  it("keeps the editor local and retains a failed draft until cancellation", async () => {
    const save = vi.fn().mockRejectedValue(new Error("storage"));
    const original = document.documentElement.dataset.uiSkin;
    const screen = render(<GlassSettings mode="light" onApply={save} />);
    const input = screen.getByLabelText("背景模糊 (px)");
    fireEvent.change(input, { target: { value: "13" } });
    fireEvent.blur(input);
    expect(save).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.uiSkin).toBe(original);
    fireEvent.click(screen.getByText("应用设置"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("未能保存"));
    expect(save.mock.calls[0][0].light.blur).toBe(13);
    fireEvent.click(screen.getByText(/取\s*消/));
    expect((input as HTMLInputElement).value).toBe("2");
    screen.unmount();
  });
  it("leaves focus and embedded content intact when switching the local skin", () => {
    const view = (glass: boolean) => (
      <SkinScope
        mode="dark"
        variables={platformThemeVariables("dark", undefined, glass ? "liquid-glass" : "standard")}
      >
        <input />
        <iframe title="monitor" />
      </SkinScope>
    );
    const ui = render(view(true));
    const input = ui.container.querySelector("input")!;
    const frame = ui.container.querySelector("iframe")!;
    input.focus();
    ui.rerender(view(false));
    expect(document.activeElement).toBe(input);
    expect(ui.container.querySelector("iframe")).toBe(frame);
    expect(ui.container.firstElementChild?.hasAttribute("data-glass-render")).toBe(false);
    ui.unmount();
  });
});

it("dispatches one ambient glass renderer and respects shell pause and opaque preferences", async () => {
  const { TechnologyBackdrop } = await import("../src/entries/theme");
  const view = (paused: boolean, opaque: number) => (
    <SkinScope
      mode="dark"
      variables={platformThemeVariables(
        "dark",
        undefined,
        "liquid-glass",
        null,
        "standard",
        normalizeGlass({ reading: { opaque }, quality: { hardware: 0 } }),
      )}
    >
      <div className="app-shell" data-signals-paused={paused || undefined}>
        <TechnologyBackdrop />
      </div>
    </SkinScope>
  );
  const ui = render(view(false, 0));
  const scope = ui.container.querySelector<HTMLElement>(".ui-skin-scope")!;
  expect(scope.querySelectorAll(".glass-scene")).toHaveLength(1);
  expect(scope.style.getPropertyValue("--lg-tint")).toBe("#1e1e22");
  ui.rerender(view(true, 0));
  await waitFor(() => expect(scope.hasAttribute("data-glass-still")).toBe(true));
  ui.rerender(view(false, 1));
  await waitFor(() => expect(scope.hasAttribute("data-glass-still")).toBe(false));
  expect(scope.hasAttribute("data-glass-solid")).toBe(true);
  ui.unmount();
  expect(scope.style.getPropertyValue("--lg-tint")).toBe("");
});

it("uses the upstream optics and contrast calculation without a browser GPU", async () => {
  const { rimDisplacement } = await import("../src/theme/skins/liquid-glass/glasswork/lens.js");
  const { pickInk, tintFloor } = await import("../src/theme/skins/liquid-glass/glasswork/adapt.js");
  const options = { bezel: 35, radius: 22 };
  expect(rimDisplacement(0, 60, 260, 120, options)[0]).toBeGreaterThan(0);
  expect(rimDisplacement(130, 60, 260, 120, options)).toEqual([0, 0]);
  expect(pickInk(0.51, "light")).toBe("light");
  expect(pickInk(0.49, "dark")).toBe("dark");
  expect(tintFloor(0.95, 0.3, "light", 0.08)).toBeGreaterThan(0.4);
});

it("assigns one lens per floating group and leaves content, nested scopes and safety controls alone", async () => {
  const { mountGlass } = await import("../src/theme/skins/liquid-glass/surfaces");
  const { container } = render(
    <div data-ui-skin="liquid-glass" data-ui-effects="standard">
      <div className="app-topbar-region">
        <header className="topbar">
          <span className="status-capsule" />
          <button className="ant-btn-primary" />
        </header>
      </div>
      <div className="panel standard-card">
        <div className="table-panel-content" />
        <div className="panel" />
      </div>
      <div className="sidebar-panel" />
      <div className="workspace-widget-card" />
      <div className="workspace-widget-card panel--media" />
      <div className="panel--control"><button className="ant-btn-primary" /></div>
      <button className="ant-btn-primary safety-action" />
      <div data-ui-skin="standard"><div className="auth-card" /></div>
    </div>,
  );
  const root = container.firstElementChild as HTMLElement;
  const vars = glassVariables(normalizeGlass({ optics: { all: 1 }, quality: { adaptive: 0 } }));
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  for (const child of root.querySelectorAll("*"))
    vi.spyOn(child, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 240, 120));
  const measured = () => [...root.querySelectorAll("[data-glass-ink]")].map((node) => node.className);
  const stop = mountGlass(root);
  try {
    await waitFor(() => expect(measured()).toEqual(["app-topbar-region", "sidebar-panel", "workspace-widget-card"]));
    expect(root.querySelectorAll('[style*="--lg-alpha"]')).toHaveLength(3);
    const bar = root.querySelector(".app-topbar-region")!;
    bar.setAttribute("inert", "");
    await waitFor(() => expect(measured()).toEqual(["sidebar-panel", "workspace-widget-card"]));
    bar.removeAttribute("inert");
    await waitFor(() => expect(measured()).toContain("app-topbar-region"));
  } finally {
    stop();
  }
  expect(measured()).toEqual([]);
  expect(root.querySelector('[style*="--lg-alpha"]')).toBeNull();
});

it("honors increased system contrast even with transparent materials enabled", async () => {
  const { mountGlass } = await import("../src/theme/skins/liquid-glass/surfaces");
  const match = window.matchMedia;
  const mock = vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...match(query),
    matches: query === "(prefers-contrast: more)",
  }));
  const root = document.createElement("div");
  const stop = mountGlass(root);
  try {
    expect(root.hasAttribute("data-glass-contrast")).toBe(true);
    expect(root.hasAttribute("data-glass-solid")).toBe(true);
    expect(root.dataset.glassRender).toMatch(/^solid\//);
  } finally {
    stop();
    mock.mockRestore();
  }
});
