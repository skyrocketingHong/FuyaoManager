/**
 * Pinned list headers in the workspace: the column header pins at the blur
 * zone's lower edge, and right below the list heading when there is one.
 * Chromium measures sticky offsets from the scroller's content edge, so the
 * workspace's top inset must be a spacer instead of padding; the bar's blur
 * layers must each span the whole bar. The CSS is asserted as source, the
 * heading measurement against the rendered TablePanel.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { cleanup, render } from '@testing-library/react';
import shellCss from '../../../../frontend/src/styles/shell.css?raw';
import pagesCss from '../../../../frontend/src/styles/pages.css?raw';
import { TablePanel } from '../../../../frontend/src/components/Panel';

function rule(css: string, selector: string) {
	return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.find(([, names]) => names.trim() === selector)?.[2] ?? '';
}

const desktopShell = shellCss.slice(
	shellCss.indexOf('@media (min-width: 992px)'),
	shellCss.indexOf('@media (prefers-reduced-transparency: reduce) {')
);
const desktopPages = pagesCss.slice(
	pagesCss.indexOf('@media (min-width: 992px)'),
	pagesCss.indexOf('.posts-table .ant-table-content > table')
);

const barOverlay = ".topbar > .scroll-edge-blur[data-edge='top']";

it('keeps the top inset of the workspace scroller out of its padding', () => {
	expect(rule(desktopShell, '.shell-content')).toContain('padding-block: 0 var(--space-4)');
	expect(rule(desktopShell, '.shell-content::before')).toContain('block-size: var(--workspace-top-inset)');
	expect(rule(shellCss, ':root')).toContain('--workspace-top-inset: calc(var(--topbar-height) + var(--space-4))');
	// A short page fills the space below the spacer without becoming scrollable.
	expect(rule(desktopPages, '.shell-content > .page-stack:not(.page-stack--fill)')).toContain(
		'min-height: calc(100% - var(--workspace-top-inset))'
	);
});

it('pins the column header below the blur zone and below a list heading', () => {
	expect(
		rule(
			desktopPages,
			'.shell-content .ant-table:not(.ant-table-scroll-horizontal) > .ant-table-container > .ant-table-content .ant-table-thead > tr > th'
		)
	).toContain('top: var(--table-head-top, var(--scroll-edge-depth))');
	expect(rule(desktopPages, '.shell-content .table-panel-content')).toContain('--panel-sticky-base: var(--scroll-edge-depth)');
	expect(rule(pagesCss, '.table-panel-content > .panel-heading')).toContain('top: var(--panel-sticky-base, 0px)');
	expect(
		rule(pagesCss, '.table-panel-content > .panel-heading ~ .data-table:not(:has(.ant-table-scroll-horizontal))')
	).toContain('--table-head-top: calc(var(--panel-sticky-base, 0px) + var(--panel-heading-block, 0px))');
});

it('blurs the whole bar with every layer and fades each one out below it', () => {
	expect(rule(shellCss, barOverlay)).toContain('--progressive-blur-tint: 36%');
	expect(rule(shellCss, `${barOverlay} > span`)).toContain('--blur-depth: 100%');
	expect(rule(shellCss, `${barOverlay} > span`)).toContain(
		'--blur-mask: linear-gradient(to bottom, #000 var(--topbar-height), transparent var(--blur-end))'
	);
	const fadeEnds = [1, 2, 3, 4, 5].map((layer) =>
		rule(shellCss, `${barOverlay} > :nth-child(${layer})`).match(/--blur-end: (.+);/)?.[1] ?? ''
	);
	// Fully masked across the bar; below it the stronger layers end sooner.
	expect(fadeEnds).toEqual([
		'100%',
		'calc(var(--topbar-height) + var(--topbar-fade-height) * 0.8)',
		'calc(var(--topbar-height) + var(--topbar-fade-height) * 0.62)',
		'calc(var(--topbar-height) + var(--topbar-fade-height) * 0.45)',
		'calc(var(--topbar-height) + var(--topbar-fade-height) * 0.3)'
	]);
});

let headingHeight = 36;
let resized: (() => void) | undefined;
const nativeObserver = globalThis.ResizeObserver;
const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
const nativeComputedStyle = window.getComputedStyle;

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
	vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
		const style = nativeComputedStyle.call(window, element, pseudo);
		if (element.classList.contains('panel-heading')) {
			Object.defineProperty(style, 'marginBottom', { configurable: true, value: '8px' });
		}
		return style;
	});
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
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
	// The heading's height plus the margin below it.
	expect(frame.style.getPropertyValue('--panel-heading-block')).toBe('44px');
	headingHeight = 64;
	resized?.();
	expect(frame.style.getPropertyValue('--panel-heading-block')).toBe('72px');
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
