import { describe, expect, it } from 'vitest';
import sidebarCss from '../../../../frontend/src/styles/sidebar/sidebar.css?raw';
import shellCss from '../../../../frontend/src/styles/shell.css?raw';

function rule(css: string, selector: string) {
	return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.find(([, names]) => names.trim() === selector)?.[2] ?? '';
}

describe('sidebar layout', () => {
	it('uses 40px rows, 44px coarse targets and one 26px icon axis', () => {
		const shell = rule(shellCss, '.app-shell.ant-layout');
		expect(shell).toContain('--sidebar-expanded-width: 208px');
		expect(shell).toContain('--sidebar-rail-width: 52px');
		const sidebar = rule(sidebarCss, '.app-sider');
		expect(sidebar).toContain('--sidebar-row-height: 40px');
		expect(sidebar).toContain('--sidebar-icon-size: 24px');
		expect(sidebar).toContain('--sidebar-axis-inset: calc((var(--sidebar-rail-width) - var(--sidebar-icon-size)) / 2)');
		expect(sidebarCss).toMatch(/@media \(pointer: coarse\)\s*\{\s*\.app-sider\s*\{\s*--sidebar-row-height: 44px/);
		expect(rule(sidebarCss, '.sidebar-row')).toContain('padding-inline: var(--sidebar-axis-inset)');
		expect(rule(sidebarCss, '.sidebar-brand a')).toContain('var(--sidebar-axis-inset)');
		expect(rule(sidebarCss, '.sidebar-group-heading')).toContain('block-size: var(--sidebar-group-height)');
		expect(rule(sidebarCss, '.sidebar-icon > svg[viewBox]')).toContain('width: 20px');
	});

	it('keeps a narrow rail beside the independently scrolling workspace', () => {
		const narrow = shellCss.slice(shellCss.indexOf('@media (max-width: 991px)'));
		expect(rule(narrow, '.app-shell.ant-layout')).toContain('--sidebar-width: var(--sidebar-rail-width)');
		expect(rule(narrow, ':root:has(.app-shell)')).toContain('height: 100dvh');
		expect(rule(shellCss, '.app-shell.ant-layout')).toContain('height: 100%');
		expect(rule(shellCss, '.app-shell.ant-layout')).toContain('overflow: hidden');
		expect(rule(shellCss, '.shell-content')).toContain('overflow-y: auto');
		expect(rule(narrow, '.shell-content')).toContain('overflow-x: hidden');
		expect(sidebarCss).toContain('-webkit-line-clamp: 2');
	});

	it('slides the inset indicator within the group under normal motion', () => {
		const selection = rule(sidebarCss, '.sidebar-nav-list[data-selected]::before');
		expect(selection).toContain('pointer-events: none');
		expect(selection).toContain('inset: 0 var(--sidebar-row-inset) auto');
		expect(sidebarCss).toMatch(/@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.sidebar-nav-list\[data-slide\]::before\s*\{\s*transition: transform var\(--motion-mid\) ease-in-out/);
	});
});
