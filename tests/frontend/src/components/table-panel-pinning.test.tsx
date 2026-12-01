/**
 * Pinned list headers in the workspace: the column header pins at the blur
 * zone's lower edge, and right below the list heading when there is one.
 * Chromium measures sticky offsets from the scroller's content edge, so the
 * workspace's top inset must be a spacer instead of padding. The CSS is
 * asserted as source, the heading measurement against the rendered TablePanel.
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

const desktopShellStart = shellCss.indexOf('@media (min-width: 992px)');
const mobileShellStart = shellCss.indexOf('@media (max-width: 991px)', desktopShellStart);
const desktopShell = shellCss.slice(desktopShellStart, mobileShellStart);
const desktopPages = pagesCss.slice(
	pagesCss.indexOf('@media (min-width: 992px)'),
	pagesCss.indexOf('.posts-table .ant-table-content > table')
);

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

it('mirrors the appearance-controlled fade and keeps coverage over the wrapped bar', () => {
	const top = rule(shellCss, ".scroll-edge-blur[data-edge='top']");
	const bottom = rule(shellCss, ".scroll-edge-blur[data-edge='bottom']");
	const edgeTint = rule(shellCss, '.scroll-edge-blur::before');
	const effects = shellCss.slice(shellCss.indexOf('@supports (backdrop-filter: blur(2px))'));
	const edgeBlur = rule(effects, '.scroll-edge-blur::before');

	expect(top).toContain('--edge-direction: to bottom');
	expect(top).toContain('--edge-solid: calc(100% - var(--scroll-edge-fade))');
	expect(top).toContain('inset-block-end: calc(-1 * var(--scroll-edge-fade))');
	expect(bottom).toContain('--edge-direction: to top');
	expect(bottom).toContain('block-size: var(--scroll-edge-fade)');
	expect(edgeTint).toContain('calc(100% - var(--appearance-transparency, 40%))');
	expect(edgeTint).toContain('linear-gradient(var(--edge-direction), var(--edge-tint) var(--edge-solid), transparent)');
	expect(edgeBlur).toContain('linear-gradient(var(--edge-direction), #000 var(--edge-solid), transparent)');
	expect(edgeBlur).toContain('var(--appearance-blur-scale, 1)');
});

it('hides the edges in accessibility modes and the bottom fade at the end of scrolling', () => {
	const accessibilityStart = shellCss.indexOf('@media (prefers-reduced-transparency: reduce), (forced-colors: active)');
	const mobileShell = shellCss.slice(mobileShellStart, accessibilityStart);
	const accessibility = shellCss.slice(accessibilityStart);
	const selector = ".scroll-edge-blur[data-edge='bottom']";

	expect(rule(shellCss, selector)).toContain('display: none');
	expect(rule(desktopShell, `:where(.shell-content[data-scroll-fade-bottom]) + ${selector}`)).toContain('display: block');
	expect(rule(mobileShell, `${selector}::before`)).toContain('animation-timeline: scroll(root block)');
	expect(rule(shellCss, 'to')).toContain('opacity: 0');
	expect(accessibilityStart).toBeGreaterThan(mobileShellStart);
	expect(rule(accessibility, '.scroll-edge-blur[data-edge]')).toContain('display: none');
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
