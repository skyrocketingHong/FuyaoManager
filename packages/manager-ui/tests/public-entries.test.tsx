import { techFill } from '../src/theme/skins/navy-tech/chart';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import * as root from '../src/index';
import * as operationbar from '../src/entries/operationbar';
import * as theme from '../src/entries/theme';
import * as motion from '../src/entries/motion';
import { compactStatusCapsules } from '../src/operationbar/useStatusCapsuleDensity';
import { PlatformTheme } from '../src/theme/PlatformTheme';
import { platformThemeVariables } from '../src/theme/appearance';

describe('public theme, motion and operationbar entries', () => {
	it('exposes capsule, theme and motion APIs from root and subpaths', () => {
		expect(root.StatusPopover).toBe(operationbar.StatusPopover);
		expect(root.PlatformTheme).toBe(theme.PlatformTheme);
		expect(root.observeEntrances).toBe(motion.observeEntrances);
		expect(root.AnimatedNumber).toBe(motion.AnimatedNumber);
		expect(root.surfaceMotion).toBe(motion.surfaceMotion);
		expect(operationbar.OperationBarItems).toBeDefined();
	});

	it('compactStatusCapsules picks largest savings first with stable order', () => {
		const capsules = [
			{ rendered: 100, expanded: 140, compact: 32 },
			{ rendered: 100, expanded: 160, compact: 32 },
			{ rendered: 100, expanded: 110, compact: 32 },
		];
		const compact = compactStatusCapsules(180, 300, capsules);
		expect(compact.has(1)).toBe(true);
	});

	it('PlatformTheme applies variables, dark mode and locale without requiring a host platform bridge', () => {
		const { unmount } = render(
			<PlatformTheme mode="dark" variables={platformThemeVariables('dark', '#1677ff')}
				extraVariables={{ '--custom-host-token': '42px' }}>
				<div>ok</div>
			</PlatformTheme>
		);
		expect(document.documentElement.classList.contains('dark')).toBe(true);
		expect(document.documentElement.style.getPropertyValue('--custom-host-token')).toBe('42px');
		unmount();
	});
});

it('preserves navy roles across isolated documents and clears overrides on a live change', () => {
	const navy = platformThemeVariables('dark', undefined, 'navy-tech');
	expect(theme.moduleThemeVariables('dark', navy, navy['--primary-fill'])).toEqual(navy);
	expect(theme.moduleThemeVariables('dark', { '--ui-skin': 'invalid' })['--ui-skin']).toBe('standard');
	expect(platformThemeVariables('light', undefined, 'navy-tech')).toEqual(navy);
	expect(theme.moduleThemeVariables('light', navy)).toEqual(navy);
	expect(platformThemeVariables('light', undefined, 'standard')['--background']).not.toBe(navy['--background']);
	for (const cssVar of [true, false]) {
		const token = root.theme.getDesignToken(theme.controlTheme('dark', navy, cssVar));
		expect(token.colorPrimary).toBe(navy['--primary-fill']);
		expect(token.colorLink).toBe(navy['--primary']);
		expect(token).toHaveProperty('managerSkin', 'navy-tech');
		expect(theme.contrastRatio(token.colorLink, token.colorPrimaryBg)).toBeGreaterThanOrEqual(4.5);
	}
	const view = render(<PlatformTheme mode="light" variables={navy} extraVariables={{ '--temporary': '1' }}>A</PlatformTheme>);
	expect(document.documentElement.dataset.uiSkin).toBe('navy-tech');
	expect(document.documentElement.style.colorScheme).toBe('dark');
	expect(document.documentElement.classList.contains('dark')).toBe(true);
	view.rerender(<PlatformTheme mode="light" variables={platformThemeVariables('light')}>B</PlatformTheme>);
	expect(document.documentElement.dataset.uiSkin).toBe('standard');
	expect(document.documentElement.style.getPropertyValue('--temporary')).toBe('');
	view.unmount();
});

it('changes surfaces and chart accents while preserving status and text contrast', () => {
	const colors = Object.values(theme.techAccents);
	expect(colors).toHaveLength(8);
	const backgrounds = new Set<string>();
	for (const color of [...colors, '#ffffff', '#000000', '#ff0000']) {
		const v = platformThemeVariables('dark', color, 'navy-tech');
		backgrounds.add(v['--background']);
		expect(v['--danger']).toBe('#ff9ca4');
		for (const bg of [v['--card'], v['--muted'], v['--accent'], theme.mixColor(v['--card'], '#ffffff', .14)]) {
			for (const text of [v['--primary'], v['--foreground'], v['--muted-foreground']])
				expect(theme.contrastRatio(text, bg), color + ' on ' + bg).toBeGreaterThanOrEqual(4.5);
			expect(theme.contrastRatio(v['--control-border'], bg)).toBeGreaterThanOrEqual(3);
		}
		expect(theme.contrastRatio('#ffffff', v['--primary-fill'])).toBeGreaterThanOrEqual(4.5);
	}
	expect(backgrounds.size).toBeGreaterThanOrEqual(colors.length);
});

it('renders the licensed signal rail only under the technology skin', () => {
	const v = platformThemeVariables('dark', theme.techAccents.gold, 'navy-tech');
	const view = render(<PlatformTheme mode="dark" cssVar variables={v}><root.ThemeRail /></PlatformTheme>);
	expect(view.container.querySelector('.theme-rail metadata')?.textContent).toContain('DataV-Team');
	view.rerender(<PlatformTheme mode="dark" variables={platformThemeVariables('dark')}><root.ThemeRail /></PlatformTheme>);
	expect(view.container.querySelector('.theme-rail')).toBeNull();
});

it('uses the plot series identity for the gradient, preserving a custom data color', () => {
	const colors = new Map([['current', '#53d6ff'], ['limit', 'hsl(10, 70%, 55%)']]);
	const fill = techFill(colors, 'column', '#0b213e');
	expect(fill({ curve: 'current' })).toContain('#53d6ff 6%');
	expect(fill({ curve: 'limit' })).toBe(colors.get('limit'));
});

it("renders one ambient field only in Technology and constrains untrusted motion levels", () => {
  const v = theme.platformThemeVariables("dark", undefined, "navy-tech", null, "static");
  const view = render(<PlatformTheme mode="dark" variables={v}><theme.TechnologyBackdrop /></PlatformTheme>);
  expect(document.documentElement.hasAttribute("data-ui-reduced-motion")).toBe(true);
  expect(view.container.querySelectorAll(".tech-dots")).toHaveLength(4);
  expect(theme.moduleThemeVariables("dark", v)["--ui-effects"]).toBe("static");
  expect(theme.moduleThemeVariables("dark", { ...v, "--ui-effects": "url(bad)" })["--ui-effects"]).toBe("standard");
  view.rerender(<PlatformTheme mode="dark" variables={platformThemeVariables("dark")}><theme.TechnologyBackdrop /></PlatformTheme>);
  expect(view.container.querySelector(".tech-backdrop")).toBeNull();
  expect(document.documentElement.hasAttribute("data-ui-reduced-motion")).toBe(false);
});

it('keeps the ambient field live when a decoration pauses and honors shell suspension', async () => {
	const v = platformThemeVariables('dark', undefined, 'navy-tech', null, 'enhanced');
	const screen = (decoration: boolean, control: boolean) => <PlatformTheme mode="dark" variables={v}>
		<div className="app-shell" data-signals-paused={control || undefined}>
			<theme.TechnologyBackdrop />
			<div data-decoration-stage="" data-available="" data-effects-paused={decoration || undefined} />
		</div>
	</PlatformTheme>;
	const view = render(screen(true, false));
	const field = view.container.querySelector('.tech-backdrop');
	const idle = () => document.documentElement.hasAttribute('data-tech-idle');
	expect(field).not.toBeNull();
	expect(idle()).toBe(false);
	view.rerender(screen(false, false));
	await Promise.resolve();
	expect(idle()).toBe(false);
	view.rerender(screen(false, true));
	await Promise.resolve();
	expect(idle()).toBe(true);
	view.rerender(screen(true, false));
	await Promise.resolve();
	expect(idle()).toBe(false);
	expect(view.container.querySelector('.tech-backdrop')).toBe(field);
	view.unmount();
});

it("preserves the complete accessible platform name for normal and display mastheads", () => {
	const title = "多模态融合智能巡检管理系统";
	const view = render(<root.PlatformMasthead title={title} />);
	expect(root.PlatformMasthead).toBe(operationbar.PlatformMasthead);
	expect(view.getByText(title).title).toBe(title);
	expect(view.container.querySelectorAll('svg[focusable="false"][aria-hidden="true"]')).toHaveLength(2);
	const longTitle = title.repeat(2);
	view.rerender(<root.PlatformMasthead variant="display" title={longTitle} />);
	expect(view.getByText(longTitle).title).toBe(longTitle);
	expect(view.container.querySelector('[data-variant="display"]')).not.toBeNull();
	expect(view.container.querySelector("[data-aligned]")).toBeNull();
	view.rerender(<root.PlatformMasthead title={title} start={<a href="/">Brand</a>}
		caption={["December 28", "Monday"]} end={<time>14:32:56</time>} />);
	expect(view.container.textContent).toBe("BrandDecember 28Monday" + title + "14:32:56");
	const brand = view.getByRole("link");
	view.rerender(<root.PlatformMasthead title={title} start={<a href="/">Brand</a>}
		caption={["December 29", "Tuesday"]} end={<time>00:00:00</time>} />);
	expect(view.getByRole("link")).toBe(brand);
	expect(view.getByText("Tuesday")).toBeTruthy();
	view.unmount();
});

it("preserves the live trigger, progress arc and focus when the skin and its motion change", () => {
	const preview = (skin: theme.PlatformSkin, effects: theme.EffectLevel) =>
		<PlatformTheme mode="dark" variables={platformThemeVariables("dark", undefined, skin, null, effects)}>
			<div className="topbar topbar-island">
				<operationbar.StatusPopover open={false} onOpenChange={() => {}} label="巡检" content="任务"
					activity={{ title: "线路", status: "进行中", progress: 37, tone: "info" }} morphActivity>
					巡检
				</operationbar.StatusPopover>
			</div>
		</PlatformTheme>;
	const view = render(preview("standard", "standard"));
	const button = view.getByRole("button", { name: "巡检，线路，进行中，37%" });
	button.focus();
	for (const level of theme.effectLevels) {
		view.rerender(preview("navy-tech", level));
		expect(document.activeElement).toBe(button);
		expect(document.documentElement.dataset.uiEffects).toBe(level);
		expect(button.getAttribute("data-capsule-stage")).toBe("active");
		expect(view.container.querySelector(".status-trigger-progress-fill")?.getAttribute("stroke-dashoffset")).toBe("63");
	}
	view.unmount();
});

it("isolates nested palettes, popups and live DOM state in both directions", async () => {
  const { SkinScope } = theme;
  const preview = (outer: theme.PlatformSkin, inner: theme.PlatformSkin, level: theme.EffectLevel) =>
    <PlatformTheme mode="light" variables={platformThemeVariables("light", undefined, outer)}>
      <SkinScope mode="light" variables={platformThemeVariables("light", undefined, inner, null, level)}>
        <root.Input defaultValue="巡检点位" />
        <div data-scroll=""><table><tbody><tr><td>72</td></tr></tbody></table></div>
        <video /><canvas /><iframe title="isolated" />
        <root.ThemeRail />
        <root.Popover open content="局部浮层"><span>触发</span></root.Popover>
      </SkinScope>
    </PlatformTheme>;
  const view = render(preview("navy-tech", "standard", "static"));
  const field = view.getByRole("textbox") as HTMLInputElement;
  const scope = field.closest<HTMLElement>("[data-ui-skin]")!;
  expect(scope.dataset.uiSkin).toBe("standard");
  expect(scope.style.colorScheme).toBe("light");
  expect(scope.querySelector(".theme-rail")).toBeNull();
  expect((await view.findByText("局部浮层")).closest("[data-ui-skin]")).toBe(scope);
  const nodes = Array.from(scope.querySelectorAll("video, canvas, iframe, tr, [data-scroll]"));
  const scroll = scope.querySelector("[data-scroll]")!;
  scroll.scrollTop = 16;
  field.focus();
  field.setSelectionRange(1, 3);
  for (const level of theme.effectLevels) {
    view.rerender(preview("standard", "navy-tech", level));
    expect(document.documentElement.dataset.uiSkin).toBe("standard");
    expect(scope.dataset.uiEffects).toBe(level);
    expect(scope.querySelector(".theme-rail")).not.toBeNull();
    expect(scope.hasAttribute("data-ui-reduced-motion")).toBe(level === "static");
    expect(document.activeElement).toBe(field);
    expect([field.value, field.selectionStart, field.selectionEnd]).toEqual(["巡检点位", 1, 3]);
    expect(scroll.scrollTop).toBe(16);
    expect(nodes.every(node => scope.contains(node))).toBe(true);
  }
  view.unmount();
});
