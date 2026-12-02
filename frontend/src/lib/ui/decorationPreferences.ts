import { appearanceStorageKey } from '../theme/index';
import {
	holidayRules,
	normalizeDecorationDateRange,
	normalizeDecorationSchedule,
	type DecorationRule
} from './decorationSchedule';

export const decorationStorageKey = 'fuyao-manager-decoration:v1';
const emptyRules: readonly DecorationRule[] = [];

export function normalizeDecorationRules(value: unknown): readonly DecorationRule[] {
	if (!Array.isArray(value)) return emptyRules;
	const rules = new Map<string, DecorationRule>();
	for (const entry of value) {
		if (!entry || typeof entry !== 'object') continue;
		const { id, effect, enabled, schedule, dateRange } = entry as Record<string, unknown>;
		if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || rules.has(id) ||
			typeof effect !== 'string' || effect.length > 64 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(effect) ||
			typeof enabled !== 'boolean') continue;
		const normalizedSchedule = normalizeDecorationSchedule(schedule);
		const normalizedRange = normalizeDecorationDateRange(dateRange);
		if (!normalizedSchedule || (dateRange !== undefined && !normalizedRange)) continue;
		rules.set(id, {
			id, effect, enabled, schedule: normalizedSchedule,
			...(normalizedRange && normalizedSchedule.mode !== 'custom' ? { dateRange: normalizedRange } : {})
		});
	}
	return [...rules.values()];
}

export function readDecorationRules(storage: Pick<Storage, 'getItem'>): readonly DecorationRule[] {
	try {
		const saved = storage.getItem(decorationStorageKey);
		if (saved !== null) return normalizeDecorationRules(JSON.parse(saved));
		const appearance = JSON.parse(storage.getItem(appearanceStorageKey) ?? '{}');
		if (Array.isArray(appearance?.decorationRules)) return normalizeDecorationRules(appearance.decorationRules);
		const legacy = appearance?.decoration;
		return legacy ? normalizeDecorationRules([{ ...legacy, id: 'legacy', enabled: true }]) : holidayRules;
	} catch {
		return emptyRules;
	}
}

function browserRules(): readonly DecorationRule[] {
	try {
		return readDecorationRules(window.localStorage);
	} catch {
		return emptyRules;
	}
}

let rules = browserRules();
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };

export const decorationSnapshot = () => rules;

export function subscribeDecoration(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function initDecorationPreferences(): () => void {
	const sync = () => {
		rules = browserRules();
		// Persist a migrated rule before an older build can overwrite its appearance preferences.
		try {
			if (rules.length && localStorage.getItem(decorationStorageKey) === null) {
				localStorage.setItem(decorationStorageKey, JSON.stringify(rules));
			}
		} catch {
			/* Keep the in-memory preference. */
		}
		emit();
	};
	const changed = (event: StorageEvent) => {
		if (event.key === decorationStorageKey || event.key === null) sync();
	};
	window.addEventListener('storage', changed);
	sync();
	return () => window.removeEventListener('storage', changed);
}

export function updateDecorationRules(update: (current: readonly DecorationRule[]) => readonly DecorationRule[]): void {
	const next = update(rules);
	if (next === rules) return;
	rules = normalizeDecorationRules(next);
	try {
		localStorage.setItem(decorationStorageKey, JSON.stringify(rules));
	} catch {
		/* Keep the in-memory preference. */
	}
	emit();
}
