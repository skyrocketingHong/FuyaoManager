import { mountDecoration, supportsReducedMotion } from 'fuyao-decorations';
import { selectDisplayEffects } from 'fuyao-decorations/display';
import { normalizeDecorationSchedule, selectDecorationRules } from 'fuyao-decorations/schedule';
import { mountDecorationCalendar } from 'fuyao-decorations/calendar-widget';
import type { DecorationPack } from 'fuyao-decorations/catalog';
import bundledStyle from 'fuyao-decorations/style.css?url&no-inline';
import bundledCalendarStyle from 'fuyao-decorations/calendar-widget.css?url&no-inline';
import { decorationEffects } from './decorationCatalog';

function createRuntime(effects: typeof decorationEffects, api: {
	mountDecoration: typeof mountDecoration;
	supportsReducedMotion: typeof supportsReducedMotion;
	selectDecorationRules: typeof selectDecorationRules;
	selectDisplayEffects: typeof selectDisplayEffects;
	mountDecorationCalendar: typeof mountDecorationCalendar;
}) {
	const availableEffects = new Set<string>(effects.map(({ id }) => id));
	return {
		effects, availableEffects,
		staticEffects: new Set([...availableEffects].filter(api.supportsReducedMotion)),
		mountDecoration: api.mountDecoration,
		selectDecorationRules: api.selectDecorationRules,
		selectDisplayEffects: api.selectDisplayEffects,
		mountDecorationCalendar: api.mountDecorationCalendar
	};
}

export const bundledDecorationRuntime = createRuntime(decorationEffects, {
	mountDecoration, supportsReducedMotion, selectDecorationRules, selectDisplayEffects, mountDecorationCalendar
});
export type DecorationRuntime = ReturnType<typeof createRuntime>;

const contract = 'fuyao.decorations.browser/v1';
const releasePath = '/decorations/versions/';
const catalogId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const loadTimeout = 4_000;
const importRelease = (url: string): Promise<unknown> => import(/* @vite-ignore */ url);

function asRuntime(module: unknown) {
	const api = module as Partial<Parameters<typeof createRuntime>[1] & { decorationPacks: readonly DecorationPack[] }> | null;
	if (!api || typeof api.mountDecoration !== 'function' || typeof api.supportsReducedMotion !== 'function' ||
		typeof api.selectDecorationRules !== 'function' || typeof api.mountDecorationCalendar !== 'function' ||
		!Array.isArray(api.decorationPacks) || !api.decorationPacks.every(pack => Array.isArray(pack?.effects))) {
		throw new TypeError('Incompatible decoration module');
	}
	const runtimeSelectDisplayEffects = typeof api.selectDisplayEffects === 'function' ? api.selectDisplayEffects : selectDisplayEffects;
	const effects: typeof decorationEffects = api.decorationPacks.flatMap(pack => pack.effects);
	const ids = new Set<string>();
	for (const effect of effects) {
		if (!validCatalogId(effect?.id) || typeof effect.label !== 'string' || ids.has(effect.id) ||
			(effect.presets !== undefined && (!Array.isArray(effect.presets) || !effect.presets.every(preset =>
				validCatalogId(preset?.id) && typeof preset.label === 'string' && normalizeDecorationSchedule(preset.schedule))))) {
			throw new TypeError('Invalid decoration catalog');
		}
		ids.add(effect.id);
	}
	return createRuntime(effects, {
		mountDecoration: api.mountDecoration,
		supportsReducedMotion: api.supportsReducedMotion,
		selectDecorationRules: api.selectDecorationRules,
		selectDisplayEffects: runtimeSelectDisplayEffects,
		mountDecorationCalendar: api.mountDecorationCalendar
	});
}

function validCatalogId(value: unknown) {
	return typeof value === 'string' && value.length <= 64 && value.trim() === value && catalogId.test(value);
}

async function readReleasePath(signal: AbortSignal) {
	const response = await fetch('/decorations/current.json', { cache: 'no-store', mode: 'same-origin', redirect: 'error', signal });
	if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
		throw new Error('No decoration release');
	}
	const manifest = await response.json();
	const version = manifest?.version;
	if (manifest?.contract !== contract || Object.keys(manifest).length !== 2 || typeof version !== 'string' ||
		!/^(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}$/.test(version) || version.trim() !== version) {
		throw new TypeError('Invalid decoration release manifest');
	}
	return `${releasePath}${version}/`;
}

async function loadStyledRuntime(readRuntime: () => Promise<DecorationRuntime>, styles: string[], signal: AbortSignal) {
	const links = styles.map(href => {
		const link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href = href;
		link.media = 'not all';
		return link;
	});
	try {
		if (signal.aborted) throw signal.reason;
		const ready = links.map(link => new Promise<void>((resolve, reject) => {
			link.onload = () => resolve();
			link.onerror = () => reject(new Error('Decoration stylesheet failed to load'));
		}));
		const aborted = new Promise<never>((_, reject) => {
			signal.addEventListener('abort', () => reject(signal.reason), { once: true });
		});
		document.head.append(...links);
		const [loaded] = await Promise.race([Promise.all([readRuntime(), ...ready]), aborted]);
		for (const link of links) link.removeAttribute('media');
		return loaded;
	} catch (error) {
		for (const link of links) link.remove();
		throw error;
	} finally {
		for (const link of links) { link.onload = null; link.onerror = null; }
	}
}

async function withinLoadDeadline<T>(load: (signal: AbortSignal) => Promise<T>) {
	if (typeof AbortSignal.timeout === 'function') return load(AbortSignal.timeout(loadTimeout));
	const controller = new AbortController();
	const timeout = window.setTimeout(() => controller.abort(), loadTimeout);
	try {
		return await load(controller.signal);
	} finally {
		window.clearTimeout(timeout);
	}
}

export async function loadDecorationRuntime(importModule = importRelease): Promise<DecorationRuntime | null> {
	try {
		return await withinLoadDeadline(async signal => {
			const path = await readReleasePath(signal);
			return loadStyledRuntime(() => importModule(`${path}index.js`).then(asRuntime), [`${path}style.css`], signal);
		});
	} catch {
		try {
			return await withinLoadDeadline(signal => loadStyledRuntime(async () => bundledDecorationRuntime,
				[bundledStyle, bundledCalendarStyle], signal));
		} catch {
			return null;
		}
	}
}
