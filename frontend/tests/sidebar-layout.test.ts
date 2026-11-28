import { describe, expect, it } from 'vitest';
import sidebarCss from '../src/styles/sidebar/sidebar.css?raw';
import baseCss from '../src/styles/base.css?raw';
import { sidebarWidths } from '../src/components/layout/sidebarMode';

function rule(css: string, selector: string) {
	return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.find(([, names]) => names.trim() === selector)?.[2] ?? '';
}

const railQuery = '@container sidebar (width < 156px)';
const railStart = sidebarCss.indexOf(railQuery);
const railEnd = sidebarCss.indexOf('\n}', railStart);
const rail = sidebarCss.slice(railStart, railEnd);
const space = (n: number) => Number(new RegExp(`--space-${n}: (\\d+)px`).exec(baseCss)?.[1]);

describe('sidebar layout', () => {
	it('uses 36px rows, 44px coarse targets and a 24px icon slot', () => {
		expect(rule(sidebarCss, '.sidebar-content')).toContain('--sidebar-row-height: 36px');
		expect(sidebarCss).toMatch(/@media \(pointer: coarse\)\s*\{\s*\.sidebar-content\s*\{\s*--sidebar-row-height: 44px/);
		expect(rule(sidebarCss, '.sidebar-content')).toContain('--sidebar-icon-size: 24px');
		expect(rule(sidebarCss, '.sidebar-row')).toContain('height: var(--sidebar-row-height)');
		expect(rule(sidebarCss, '.sidebar-row')).toContain('gap: var(--space-2)');
		expect(rule(sidebarCss, '.sidebar-group-heading')).toContain('block-size: var(--sidebar-group-height)');
		expect(rule(sidebarCss, '.sidebar-icon > svg[viewBox]')).toContain('width: 20px');
	});

	it('keeps the expanded content line at 16px and centers rail icons at 26px', () => {
		const content = rule(sidebarCss, '.sidebar-content');
		expect(content).toContain('--sidebar-padding: var(--space-1)');
		expect(content).toContain('--sidebar-gutter: var(--space-4)');
		expect(space(1) + space(4)).toBe(16);
		expect(rail).toContain('--sidebar-gutter: var(--space-3)');
		expect(space(1) + space(3) + 24 / 2).toBe(sidebarWidths.icons / 2);
	});

	it('has no rail flyout styling or vertical geometry overrides', () => {
		expect(railStart).toBeGreaterThan(-1);
		expect(rail).not.toMatch(/^\s*(?:height|(?:min-|max-)?block-size|padding-block(?:-\w+)?|margin-block(?:-\w+)?):/m);
		expect(sidebarCss.slice(0, railStart) + sidebarCss.slice(railEnd)).not.toContain("[data-mode='icons']");
	});

	it('slides a non-interactive indicator within the group under normal motion', () => {
		expect(rule(sidebarCss, '.sidebar-nav-list[data-selected]::before')).toContain('pointer-events: none');
		expect(sidebarCss).toMatch(/@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.sidebar-nav-list\[data-slide\]::before\s*\{\s*transition: transform var\(--motion-mid\) ease-in-out/);
	});
});
