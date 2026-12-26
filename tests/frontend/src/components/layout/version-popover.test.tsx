/**
 * VersionPopover tests (the robot platform's capsule morph, ported for the
 * top bar's version details). jsdom has no layout and no Web Animations API,
 * so sizes come from a getBoundingClientRect stand-in and Element.animate is
 * replaced by a recorder whose `finished` the test settles by hand. Covered:
 * the surface morphs from the capsule's size to the details' size with the
 * timing for the activation method, the details fade in and take focus, Escape closes
 * and returns focus to the capsule while the surface morphs back, the details
 * stay mounted but inert during that morph, an outside click closes too,
 * reduced motion and a browser without Web Animations show the final size
 * directly, and PlatformVersion loads the running service version on open.
 * The antd chain is loaded after NODE_ENV is set to development (restored
 * afterwards), matching the other shell suites.
 */
// @vitest-environment jsdom
import { useState } from 'react';
import { describe, expect, it, vi, afterAll, afterEach, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import zh from '../../../../../frontend/src/lib/i18n/locales/zh-CN.json';
import { version, buildNumber } from '../../../../../frontend/package.json';
import { displayVersion } from '../../../../../frontend/src/lib/updates/version.mjs';

declare const process: { env: { NODE_ENV: string | undefined } };

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'development';

const apiRequest = vi.fn();
vi.mock('../../../../../frontend/src/lib/api/client', () => ({
	api: (...args: unknown[]) => apiRequest(...args)
}));

const [
	{ ConfigProvider },
	{ default: PlatformVersion },
	{ default: VersionPopover },
	{ setLocale }
] = await Promise.all([
	import('antd'),
	import('../../../../../frontend/src/components/layout/PlatformVersion'),
	import('manager-ui/indicators').then((m) => ({ default: m.VersionPopover })),
	import('../../../../../frontend/src/lib/i18n/index')
]);

const capsuleSize = { width: 96, height: 32 };
const detailsSize = { width: 240, height: 96 };
const capsuleBounds = { ...capsuleSize, left: 544, top: 4 };
const detailsBounds = { ...detailsSize, left: 400, top: 44 };
let popupLayout = detailsBounds;
let visibleSurface = detailsBounds;
const label = zh['common.versionDetails'].replace('{version}', displayVersion(version));

function Harness() {
	const [open, setOpen] = useState(false);
	return (
		<ConfigProvider theme={{ token: { motion: false } }}>
			<VersionPopover
				open={open}
				onOpenChange={setOpen}
				label={label}
				content={
					<div className="version-facts">
						<span>
							{zh['updates.appLabel']} {version}
						</span>
					</div>
				}
			>
				<span className="version-badge-label">{zh['updates.versionTag']}</span>
				<span className="version-text">{version}</span>
			</VersionPopover>
		</ConfigProvider>
	);
}

// Sizes by class: the capsule, the details panel and (the same box) the
// surface around it. Anything else measures as jsdom's default zero box.
function rectFor(element: Element) {
	const classes = (element.getAttribute('class') ?? '').split(/\s+/);
	if (classes.includes('version-capsule')) {
		return new DOMRect(6, 520, element.closest('.sidebar-version--compact') ? 40 : 192, 38);
	}
	if (classes.includes('status-popover')) return new DOMRect(6, 416, 240, 96);
	if (classes.includes('status-popover-surface')) {
		return new DOMRect(visibleSurface.left, visibleSurface.top, visibleSurface.width, visibleSurface.height);
	}
	const { left, top, width, height } = classes.includes('topbar-version')
		? capsuleBounds
		: classes.includes('version-popover-surface')
			? visibleSurface
			: classes.includes('version-popover')
				? popupLayout
				: classes.includes('version-popover-content')
					? visibleSurface
				: { left: 0, top: 0, width: 0, height: 0 };
	return {
		width,
		height,
		top,
		left,
		right: left + width,
		bottom: top + height,
		x: left,
		y: top,
		toJSON: () => ({})
	} as DOMRect;
}

type Recorded = {
	target: Element;
	keyframes: Keyframe[];
	options: KeyframeAnimationOptions;
	cancel: ReturnType<typeof vi.fn>;
	finish: () => void;
};
const animations: Recorded[] = [];

function installLayout() {
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
		return rectFor(this);
	});
}

function installAnimate() {
	Object.defineProperty(Element.prototype, 'animate', {
		configurable: true,
		writable: true,
		value: function animate(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
			let finish!: () => void;
			const finished = new Promise<void>((resolve) => {
				finish = resolve;
			});
			const cancel = vi.fn(() => {
				if (this.classList.contains('version-popover-surface')) visibleSurface = popupLayout;
			});
			animations.push({ target: this, keyframes, options, cancel, finish });
			return { cancel, finished } as unknown as Animation;
		}
	});
}

function reduceMotion(matches: boolean) {
	vi.spyOn(window, 'matchMedia').mockImplementation(
		(query: string) =>
			({
				matches: query.includes('reduce') && matches,
				media: query,
				onchange: null,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
				addListener: () => undefined,
				removeListener: () => undefined,
				dispatchEvent: () => false
			}) as MediaQueryList
	);
}

const capsule = () => screen.getByRole('button', { name: label });
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const capsuleFrame = {
	transform: `translate(${192 * (1 - 0.93)}px, -6px) scale(0.93, 0.93)`,
	transformOrigin: '0 0',
	opacity: 0
};
const detailsFrame = {
	transform: 'translate(0px, 0px) scale(1, 1)',
	transformOrigin: '0 0',
	opacity: 1
};

beforeEach(() => {
	vi.clearAllMocks();
	animations.length = 0;
	popupLayout = detailsBounds;
	visibleSurface = detailsBounds;
	localStorage.clear();
	setLocale('zh-CN');
	installLayout();
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	Reflect.deleteProperty(Element.prototype, 'animate');
});

afterAll(() => {
	process.env.NODE_ENV = originalNodeEnv;
});

describe('VersionPopover', () => {
	it('morphs the details surface from the capsule, then back on Escape with focus restored', async () => {
		installAnimate();
		render(<Harness />);
		expect(capsule().getAttribute('aria-expanded')).toBe('false');
		expect(capsule().getAttribute('aria-haspopup')).toBe('dialog');
		// Closed: the trigger only announces that a dialog opens.
		expect(capsule().getAttribute('aria-controls')).toBeNull();

		fireEvent.click(capsule());
		await waitFor(() => expect(dialog()).not.toBeNull());
		expect(capsule().getAttribute('aria-expanded')).toBe('true');
		expect(capsule().getAttribute('aria-controls')).toBe(dialog()!.id);
		expect(dialog()!.getAttribute('aria-label')).toBe(label);
		expect(document.activeElement).toBe(dialog());

		const surface = dialog()!.closest('.version-popover-surface');
		expect(surface).not.toBeNull();
		expect(animations).toHaveLength(2);
		expect(animations[0].target).toBe(surface);
		expect(animations[0].keyframes).toEqual([capsuleFrame, { opacity: 1, offset: 0.45 }, detailsFrame]);
		expect(animations[0].options).toMatchObject({
			duration: 240,
			easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
			fill: 'backwards'
		});
		expect(animations[1].target).toBe(dialog()!.firstElementChild);
		expect(animations[1].keyframes).toEqual([
			{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'translateY(0px)' }
		]);
		expect(animations[1].options).toMatchObject({ duration: 240, easing: 'ease-out', fill: 'backwards' });

		fireEvent.keyDown(dialog()!, { key: 'Escape' });
		await waitFor(() => expect(capsule().getAttribute('aria-expanded')).toBe('false'));
		expect(document.activeElement).toBe(capsule());
		// The surface morphs back to the capsule's size; until it lands, the
		// details stay mounted and take no focus.
		expect(animations).toHaveLength(4);
		expect(animations[2].target).toBe(surface);
		expect(animations[2].keyframes).toEqual([detailsFrame, capsuleFrame]);
		expect(animations[2].options).toMatchObject({ duration: 120, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'both' });
		expect(animations[0].cancel).toHaveBeenCalled();
		expect(dialog()).not.toBeNull();
		expect(dialog()!.hasAttribute('inert')).toBe(true);

		await act(async () => {
			animations[2].finish();
		});
		// The capsule opens the details again after the morph back.
		fireEvent.click(capsule());
		await waitFor(() => expect(capsule().getAttribute('aria-expanded')).toBe('true'));
	});

	it('reopens from the surface currently on screen during a close', async () => {
		installAnimate();
		const nativeFocus = HTMLElement.prototype.focus;
		vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, options) {
			// jsdom does not enforce inert when focus() is called.
			if (!this.closest('[inert]')) nativeFocus.call(this, options);
		});
		render(<Harness />);
		fireEvent.click(capsule());
		await waitFor(() => expect(document.activeElement).toBe(dialog()));
		fireEvent.keyDown(dialog()!, { key: 'Escape' });
		visibleSurface = { left: 448, top: 24, width: 180, height: 72 };
		fireEvent.click(capsule());
		await waitFor(() => expect(capsule().getAttribute('aria-expanded')).toBe('true'));

		expect(animations[2].cancel).toHaveBeenCalled();
		expect(animations[4].keyframes[0]).toMatchObject({
			transform: 'translate(48px, -20px) scale(0.75, 0.75)'
		});
		expect(dialog()!.hasAttribute('inert')).toBe(false);
		expect(document.activeElement).toBe(dialog());
		await act(async () => {
			animations[2].finish();
		});
		expect(capsule().getAttribute('aria-expanded')).toBe('true');
	});

	it('rebases the displayed surface only when Ant Design changes its layout', async () => {
		installAnimate();
		render(<Harness />);
		fireEvent.click(capsule());
		await waitFor(() => expect(document.activeElement).toBe(dialog()));
		const popup = dialog()!.closest<HTMLElement>('.version-popover')!;

		// The transform changes the drawn bounds, but not Ant Design's layout.
		visibleSurface = { left: 448, top: 24, width: 180, height: 72 };
		await act(async () => popup.style.setProperty('--test-alignment', '1'));
		expect(animations).toHaveLength(2);

		// Ant Design moves the layout 50px left and up. Until the animation is
		// retargeted, the same in-flight transform draws 50px left and up too.
		popupLayout = { ...detailsBounds, left: 350, top: -6 };
		visibleSurface = { ...visibleSurface, left: 398, top: -26 };
		await act(async () => popup.style.setProperty('--test-alignment', '2'));

		expect(animations).toHaveLength(3);
		expect(animations[2].keyframes).toEqual([
			{ ...detailsFrame, transform: 'translate(98px, 30px) scale(0.75, 0.75)' },
			{ opacity: 1, offset: 0.45 },
			detailsFrame
		]);
	});

	it('closes on an outside click', async () => {
		installAnimate();
		render(<Harness />);
		fireEvent.click(capsule());
		await waitFor(() => expect(dialog()).not.toBeNull());

		const backdrop = document.querySelector('.version-popover-backdrop')!;
		expect(fireEvent.pointerDown(backdrop)).toBe(false);
		fireEvent.click(backdrop);
		await waitFor(() => expect(capsule().getAttribute('aria-expanded')).toBe('false'));
	});

	it('shows the details at their final size under reduced motion', async () => {
		reduceMotion(true);
		installAnimate();
		render(<Harness />);

		fireEvent.click(capsule());
		await waitFor(() => expect(dialog()).not.toBeNull());
		expect(animations).toHaveLength(1);
		expect(animations[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
		expect(animations[0].options).toMatchObject({ duration: 120 });
		expect(document.activeElement).toBe(dialog());

		fireEvent.keyDown(dialog()!, { key: 'Escape' });
		await waitFor(() => expect(capsule().getAttribute('aria-expanded')).toBe('false'));
		expect(animations).toHaveLength(2);
		expect(animations[1].keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
		expect(document.activeElement).toBe(capsule());
	});

	it('works without the Web Animations API', async () => {
		render(<Harness />);

		fireEvent.click(capsule());
		await waitFor(() => expect(dialog()).not.toBeNull());
		expect(capsule().getAttribute('aria-expanded')).toBe('true');
		expect(document.activeElement).toBe(dialog());

		fireEvent.keyDown(dialog()!, { key: 'Escape' });
		await waitFor(() => expect(capsule().getAttribute('aria-expanded')).toBe('false'));
		expect(document.activeElement).toBe(capsule());
	});
});

describe('PlatformVersion (library StatusPopover capsule)', () => {
	const response = { data: { version: '1.2.3', commit: 'abcdef0123' }, etag: null };

	function renderVersion(compact = false) {
		// Mocked button bounds enable antd's click wave, which mounts a separate React
		// root outside cleanup(). Keep the capsule's own Web Animations under test.
		render(
			<ConfigProvider wave={{ disabled: true }} theme={{ token: { motion: false } }}>
				<PlatformVersion compact={compact} />
			</ConfigProvider>
		);
	}

	function deferVersion() {
		let resolve!: (result: typeof response) => void;
		apiRequest.mockReturnValueOnce(new Promise<typeof response>((done) => { resolve = done; }));
		return () => resolve(response);
	}

	function installSidebarMotion() {
		installAnimate();
		vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(800);
		vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(600);
		visibleSurface = { ...detailsSize, left: 6, top: 416 };
		return deferVersion();
	}

	it.each([
		['mouse', false, 240, 160],
		['touch', true, 300, 210],
		['keyboard', true, 180, 120]
	] as const)('opens upward from the actual sidebar trigger and closes with %s timing', async (input, compact, enter, exit) => {
		installSidebarMotion();
		renderVersion(compact);
		const button = capsule();
		const activate = () => {
			if (input !== 'keyboard') fireEvent.pointerDown(button, { pointerType: input });
			fireEvent.click(button, { detail: input === 'keyboard' ? 0 : 1 });
		};
		activate();
		await waitFor(() => expect(animations).toHaveLength(2));
		const [surface, body] = animations;
		const start = `translate(${(compact ? 20 : 96) * (1 - 0.93)}px, ${96 * (1 - 0.93) + 6}px) scale(0.93, 0.93)`;
		expect(surface.keyframes[0]).toMatchObject({ transform: start, opacity: 0 });
		expect(surface.options).toMatchObject({ duration: enter, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
		expect(button.style.getPropertyValue('--version-duration')).toBe(`${enter}ms`);
		expect(body.keyframes[0]).toMatchObject({ transform: 'translateY(4px)', opacity: 0 });
		expect(body.options).toMatchObject({ duration: enter, easing: 'ease-out' });
		expect(body.options.delay).toBeUndefined();
		expect(dialog()!.querySelector('.status-popover-joint')).toBeNull();
		expect(surface.target.hasAttribute('data-status-popover-panel')).toBe(false);
		await act(async () => surface.finish());
		if (input === 'keyboard') fireEvent.keyDown(dialog()!, { key: 'Escape' });
		else activate();
		await waitFor(() => expect(animations).toHaveLength(4));
		expect(animations[2].options).toMatchObject({ duration: exit, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
		expect(animations[2].keyframes.at(-1)).toMatchObject({ transform: start, opacity: 0 });
		expect(animations[3].options.duration).toBe(exit * 0.7);
		expect(animations[3].keyframes[1]).toMatchObject({ opacity: 0 });
		expect(document.activeElement).toBe(button);
	});

	it('reverses the sidebar surface and text from the displayed frame without reopening a stale transition', async () => {
		const finishAbortedRequest = installSidebarMotion();
		const finishRetry = deferVersion();
		renderVersion();
		const button = capsule();
		fireEvent.click(button, { detail: 1 });
		await waitFor(() => expect(animations).toHaveLength(2));
		const [surface, body] = animations;
		// jsdom does not apply WAAPI transforms. Supply the same frame to layout and computed style.
		vi.stubGlobal('DOMMatrixReadOnly', class { a = 0.96875; d = 0.96875; e = 4; f = 9; });
		visibleSurface = { left: 10, top: 425, width: 232.5, height: 93 };
		Object.assign((surface.target as HTMLElement).style, { transform: 'matrix(0.96875, 0, 0, 0.96875, 4, 9)', opacity: '0.6' });
		(body.target as HTMLElement).style.opacity = '0.25';
		fireEvent.click(button, { detail: 1 });
		expect(surface.cancel).toHaveBeenCalled();
		fireEvent.click(button, { detail: 1 });
		expect(animations[2].cancel).toHaveBeenCalled();
		for (const index of [2, 4]) {
			expect(animations[index].keyframes[0]).toMatchObject({ opacity: 0.6, transform: 'translate(4px, 9px) scale(0.96875, 0.96875)' });
			expect(animations[index + 1].keyframes[0]).toMatchObject({ opacity: 0.25, transform: 'translateY(3px)' });
		}
		await act(async () => {
			animations[2].finish();
			finishAbortedRequest();
		});
		expect(button.getAttribute('aria-expanded')).toBe('true');
		expect(document.activeElement).toBe(dialog());
		expect(dialog()!.querySelector('[aria-busy="true"]')).not.toBeNull();
		await act(async () => finishRetry());
		expect(dialog()!.textContent).toContain(response.data.commit);
	});

	it('uses only a short fade for the sidebar when motion is reduced', async () => {
		installSidebarMotion();
		reduceMotion(true);
		renderVersion();
		fireEvent.click(capsule());
		await waitFor(() => expect(animations).toHaveLength(1));
		expect(animations[0].options.duration).toBe(120);
		expect(animations[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
	});

	it('loads the running service version inside the shared capsule popover on open', async () => {
		const finish = deferVersion();
		renderVersion();
		const trigger = capsule();
		expect(trigger.classList.contains('status-trigger')).toBe(true);
		expect(apiRequest).not.toHaveBeenCalled();
		expect(trigger.textContent).toContain(displayVersion(version));
		expect(trigger.getAttribute('aria-expanded')).toBe('false');

		fireEvent.click(trigger);
		await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('true'));
		expect(capsule()).toBe(trigger);
		expect(dialog()).not.toBeNull();
		expect(dialog()!.querySelector('[aria-busy="true"]')).not.toBeNull();
		expect(dialog()!.querySelectorAll('.status-trigger-wave > i')).toHaveLength(4);
		const commit = dialog()!.querySelector('.version-commit');
		expect(commit?.closest('[aria-hidden="true"]')).toBeTruthy();

		await act(async () => { finish(); });
		expect(dialog()!.querySelector('[aria-busy="false"]')).not.toBeNull();
		expect(dialog()!.querySelector('.status-trigger-wave')).toBeNull();
		expect(dialog()!.querySelector('.version-commit')).toBe(commit);
		expect(commit?.textContent).toBe(response.data.commit);
		expect(dialog()!.textContent).toContain(buildNumber);
		expect(dialog()!.textContent).toContain('abcdef0123');
		expect(dialog()!.textContent).toContain('1.2.3');
		expect(apiRequest.mock.calls[0].slice(0, 2)).toEqual(['GET', '/api/v1/version']);

		fireEvent.keyDown(dialog()!, { key: 'Escape' });
		await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
		await waitFor(() => expect(document.activeElement).toBe(trigger));
		fireEvent.click(trigger);
		await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('true'));
		expect(capsule()).toBe(trigger);
		expect(apiRequest).toHaveBeenCalledTimes(1);
	});

	it('shows failure details and retries when reopened', async () => {
		apiRequest.mockRejectedValueOnce(new Error('Service unavailable'));
		const finish = deferVersion();
		renderVersion();
		const trigger = capsule();
		fireEvent.click(trigger);
		await waitFor(() => expect(dialog()?.textContent).toContain(zh['updates.versionUnknown']));
		expect(trigger.getAttribute('aria-expanded')).toBe('true');

		fireEvent.keyDown(dialog()!, { key: 'Escape' });
		await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
		fireEvent.click(trigger);
		await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('true'));
		expect(apiRequest).toHaveBeenCalledTimes(2);
		await act(async () => { finish(); });
		await waitFor(() => expect(dialog()!.textContent).toContain('abcdef0123'));
	});
});
