/**
 * Pinned list headers in the workspace: the column header pins below the
 * toolbar, and right below the list heading when there is one.
 * Chromium measures sticky offsets from the scroller's content edge, so the
 * workspace's top inset must be a spacer instead of padding. The CSS is
 * asserted as source, the heading measurement against the rendered TablePanel.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createRef } from 'react';
import { cleanup, render } from '@testing-library/react';
import blurCss from 'manager-ui/styles/progressive-blur.css?raw';
import shellCss from '../../../../frontend/src/styles/shell.css?raw';
import baseCss from '../../../../frontend/src/styles/base.css?raw';
import statusbarCss from '../../../../frontend/src/styles/statusbar/statusbar.css?raw';
import pagesCss from '../../../../frontend/src/styles/pages.css?raw';
import { TablePanel } from 'manager-ui/cards';

function rule(css: string, selector: string) {
	return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.find(([, names]) => names.trim() === selector)?.[2] ?? '';
}

const desktopShellStart = shellCss.indexOf('@media (min-width: 992px)');
const desktopShell = shellCss.slice(desktopShellStart);
const desktopPages = pagesCss.slice(
	pagesCss.indexOf('@media (min-width: 992px)'),
	pagesCss.indexOf('.posts-table .ant-table-content > table')
);

it('keeps the top inset of the workspace scroller out of its padding', () => {
	expect(rule(desktopShell, '.shell-content')).toContain('padding-block-start: 0');
	expect(rule(desktopShell, '.shell-content::before')).toContain('block-size: var(--workspace-top-inset)');
	expect(rule(shellCss, ':root')).toContain('--workspace-top-inset: var(--scroll-edge-depth)');
	// The spacers and a short page fit within the workspace viewport.
	expect(rule(desktopPages, '.shell-content > .page-stack:not(.page-stack--fill)')).toContain(
		'min-height: calc(100% - var(--workspace-top-inset) - var(--workspace-bottom-inset))'
	);
});

it('keeps the workspace end spacer after the last panel of long pages', () => {
	const naturalPage = rule(pagesCss, '.shell-content > .page-stack:not(.page-stack--fill)');
	const spacer = rule(shellCss, '.shell-content::after');
	expect(spacer).toContain('flex: none');
	expect(spacer).toContain('block-size: var(--workspace-bottom-inset)');
	expect(naturalPage).toContain('flex: 0 0 auto');
	expect(naturalPage).toContain('min-height: calc(100% - var(--workspace-bottom-inset))');
});

it('pins the column header below the toolbar and below a list heading', () => {
	expect(
		rule(
			desktopPages,
			'.shell-content .ant-table:not(.ant-table-scroll-horizontal) > .ant-table-container > .ant-table-content .ant-table-thead > tr > th'
		)
	).toContain('top: var(--table-head-top, var(--scroll-edge-depth))');
	expect(rule(desktopPages, '.shell-content .table-panel-content')).toContain('--panel-sticky-base: var(--scroll-edge-depth)');
	const heading = rule(pagesCss, '.table-panel-content > .standard-card-heading');
	expect(heading).toContain('top: var(--panel-sticky-base, 0px)');
	expect(heading).not.toMatch(/margin-(?:bottom|block)/);
	expect(rule(pagesCss, '.shell-content .table-panel-content:has(> .data-table)')).toContain('overflow: clip');
	expect(
		rule(pagesCss, '.table-panel-content > .standard-card-heading ~ .data-table:not(:has(.ant-table-scroll-horizontal))')
	).toContain('--table-head-top: calc(var(--panel-sticky-base, 0px) + var(--panel-heading-block, 0px))');
});

it('keeps narrow lists at their content height and scrolls the table inside its frame', () => {
	const narrowPages = pagesCss.slice(pagesCss.indexOf('@media (max-width: 991px)'), pagesCss.indexOf('.subtle,'));
	const viewport = rule(narrowPages, '.data-table .ant-table-content');
	expect(rule(narrowPages, '.page-stack--fill,\n\t.page-stack--fill > .fill-height')).toContain('flex: none');
	expect(viewport).toContain('overflow-x: auto');
	expect(viewport).toContain('--table-head-top: 0px');
	expect(rule(desktopPages, '.data-table .ant-table-content')).toBe('');
});

it('uses the actual toolbar height and ends the top fade at the desktop pin offset', () => {
	const tokens = rule(shellCss, ':root');
	const top = rule(shellCss, ".scroll-edge-blur[data-edge='top']");
	const bottom = rule(shellCss, ".scroll-edge-blur[data-edge='bottom']");
	const edgeTint = rule(blurCss, '.progressive-blur::before');
	const effects = blurCss.slice(blurCss.indexOf('@supports'));
	const edgeBlur = rule(effects, '.progressive-blur::before');

	// The fade depth is the workspace's top gap; it equals the inline and
	// bottom inset so all four edges sit at the same distance.
	expect(tokens).toContain('--scroll-edge-fade-depth: var(--space-4)');
	expect(rule(shellCss, '.shell-content')).toContain('padding-inline: var(--space-4)');
	expect(rule(shellCss, '.shell-content')).toContain('--workspace-bottom-inset: max(var(--space-4), env(safe-area-inset-bottom, 0px))');
	expect(tokens).toContain('--scroll-edge-depth: calc(var(--topbar-height) + var(--scroll-edge-fade-depth))');
	expect(rule(shellCss, '::view-transition-group(workspace)')).toContain('clip-path: inset(var(--scroll-edge-depth) 0 0)');
	expect(rule(blurCss, '.progressive-blur[data-edge="top"]')).toContain('--blur-direction: to bottom');
	expect(top).toContain('inset-block: 0 calc(-1 * var(--scroll-edge-fade-depth))');
	expect(top).toContain('z-index: 0');
	expect(rule(blurCss, '.progressive-blur[data-edge="bottom"]')).toContain('--blur-direction: to top');
	expect(bottom).toContain('block-size: var(--scroll-edge-fade-depth)');
	expect(edgeTint).toContain('inset: 0');
	expect(rule(shellCss, '.scroll-edge-blur')).toContain('--progressive-blur-tint: var(--appearance-opacity, 60%)');
	expect(edgeTint).toContain('var(--progressive-blur-tint, 60%)');
	expect(edgeTint).toContain('linear-gradient(var(--blur-direction), var(--blur-tint), transparent)');
	expect(edgeBlur).toContain('linear-gradient(var(--blur-direction), #000 50%, transparent)');
	expect(edgeBlur).toContain('backdrop-filter: blur(4px)');
});

it('rests the bar controls on its bottom edge so their gap to the content is the shared inset', () => {
	// Bar height = control height + the room above it; nothing below the controls.
	expect(rule(baseCss, ':root')).toContain('--topbar-height: calc(var(--topbar-control-height) + var(--space-4))');
	const bar = rule(statusbarCss, '.topbar');
	expect(bar).toContain('height: var(--topbar-height)');
	expect(bar).toContain('align-items: flex-end');
	expect(bar).not.toMatch(/padding-block/);
});

it('fades each painted edge from its workspace flag and respects accessibility preferences', () => {
	const accessibilityStart = shellCss.indexOf('@media (prefers-reduced-transparency: reduce), (forced-colors: active)');
	const accessibility = shellCss.slice(accessibilityStart);
	const activeSelectors = [
		'.topbar:has(+ .workspace-surface > .shell-content[data-scroll-fade-top]) > .scroll-edge-blur',
		'.shell-content[data-scroll-fade-bottom] + .scroll-edge-blur'
	].join(',\n');
	expect(rule(shellCss, '.scroll-edge-blur')).toContain('--progressive-blur-opacity: var(--edge-opacity, 0)');
	expect(rule(blurCss, '.progressive-blur::before')).toContain('opacity: var(--progressive-blur-opacity, 1)');
	expect(rule(shellCss, activeSelectors)).toContain('--edge-opacity: 1');
	expect(blurCss).toMatch(/@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.progressive-blur::before\s*\{\s*transition: opacity var\(--motion-mid, 300ms\) ease-in-out/);
	expect(rule(accessibility, '.scroll-edge-blur[data-edge]')).toContain('display: none');
});

let headingHeight = 36;
let resized: (() => void) | undefined;
const nativeObserver = globalThis.ResizeObserver;
const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');

beforeEach(() => {
	headingHeight = 36;
	resized = undefined;
	// Assign directly: the shared fixture defines the property as writable only.
	globalThis.ResizeObserver = class {
		constructor(callback: () => void) {
			resized = callback;
		}
		observe(): void {}
		unobserve(): void {}
		disconnect(): void {}
	} as unknown as typeof ResizeObserver;
	Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => headingHeight });
});

afterEach(() => {
	cleanup();
	globalThis.ResizeObserver = nativeObserver;
	if (offsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight);
});

it('publishes the heading block and follows its changes', () => {
	render(
		<TablePanel title="Releases">
			<div className="data-table" />
		</TablePanel>
	);
	const frame = document.querySelector<HTMLElement>('.table-panel-content')!;
	expect(frame.style.getPropertyValue('--panel-heading-block')).toBe('36px');
	headingHeight = 64;
	resized?.();
	expect(frame.style.getPropertyValue('--panel-heading-block')).toBe('64px');
});

it('leaves the block unset without a heading and still hands the frame to the page ref', () => {
	const ref = createRef<HTMLDivElement>();
	const view = render(
		<TablePanel contentRef={ref}>
			<div className="data-table" />
		</TablePanel>
	);
	const frame = document.querySelector<HTMLElement>('.table-panel-content')!;
	expect(ref.current).toBe(frame);
	expect(frame.style.getPropertyValue('--panel-heading-block')).toBe('');
	expect(resized).toBeUndefined();
	view.unmount();
	expect(ref.current).toBeNull();
});
