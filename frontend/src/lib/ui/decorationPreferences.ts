import { normalizeCalendarInterval } from 'fuyao-decorations/calendar';
import { appearanceStorageKey } from '../theme/index';
import { allPresetRules, holidayRules, presetRuleId, presetRules } from './decorationCatalog';
import { bundledDecorationRuntime, loadDecorationRuntime, type DecorationRuntime } from './decorationRuntime';
import {
	normalizeDecorationDateRange, normalizeDecorationSchedule, sameDecorationSchedule, type DecorationRule
} from 'fuyao-decorations/schedule';

export const decorationStorageKey = 'fuyao-manager-decoration:v3';
const previousCalendarKey = 'fuyao-manager-decoration:v2';
const previousKey = 'fuyao-manager-decoration:v1';
const bundledPresets = new Map(allPresetRules.map(rule => [rule.id, rule]));
let allPresets = allPresetRules;
let defaultPresets = holidayRules;
let presets = bundledPresets;
let defaults = new Set(holidayRules.map(rule => rule.id));
const emptyRules: readonly DecorationRule[] = [];
const token = '[a-z][a-z0-9]*(?:-[a-z0-9]+)*';
const effectId = new RegExp(`^${token}$`);
const presetId = new RegExp(`^preset:${token}:${token}$`);
const isPreset = (id: unknown): id is string => typeof id === 'string' && id.length <= 136 && presetId.test(id);
const isRuleId = (id: unknown): id is string => typeof id === 'string' && (/^[\w-]{1,80}$/.test(id) || isPreset(id));

function normalizeSavedSchedule(value: unknown, id: string, effect: string) {
	// The original festival templates all used 2020 as their nominal year.
	const preset = bundledPresets.get(id) ?? presets.get(id);
	if (preset?.effect === effect && value && typeof value === 'object' && 'start' in value &&
		typeof value.start === 'string' && value.start.startsWith('2020-')) {
		const template = normalizeCalendarInterval(value, { preset: true });
		if (template && sameDecorationSchedule(preset.schedule, template)) return template;
	}
	return normalizeDecorationSchedule(value);
}

export function normalizeDecorationRules(value: unknown): readonly DecorationRule[] {
	if (!Array.isArray(value)) return emptyRules;
	const rules = new Map<string, DecorationRule>();
	for (const entry of value) {
		if (!entry || typeof entry !== 'object') continue;
		const { id, effect, enabled, schedule, dateRange } = entry as Record<string, unknown>;
		if (!isRuleId(id) || rules.has(id) || typeof effect !== 'string' || effect.length > 64 ||
			!effectId.test(effect) || typeof enabled !== 'boolean') continue;
		const normalizedSchedule = normalizeSavedSchedule(schedule, id, effect);
		const normalizedRange = normalizeDecorationDateRange(dateRange);
		if (!normalizedSchedule || (dateRange !== undefined && !normalizedRange)) continue;
		rules.set(id, {
			id, effect, enabled, schedule: normalizedSchedule,
			...(normalizedRange && normalizedSchedule.mode !== 'custom' ? { dateRange: normalizedRange } : {})
		});
	}
	return [...rules.values()];
}

type SavedSchedule = {
	rules: readonly DecorationRule[];
	order: string[];
	hidden: string[];
	disabled: string[];
	/** A customized pre-catalog schedule remains an explicit selection, including packs absent at migration. */
	explicitSelection?: true;
};
const initial: SavedSchedule = { rules: [], order: [], hidden: [], disabled: [] };
const suppressed = (): SavedSchedule => ({ ...initial, hidden: [...defaults] });

function readIds(value: unknown, valid: (id: unknown) => id is string): string[] {
	return Array.isArray(value) ? [...new Set(value.filter(valid))] : [];
}

function resolve(saved: SavedSchedule): readonly DecorationRule[] {
	const selected = new Set(saved.order);
	const rules = new Map(allPresets.filter(rule => !saved.hidden.includes(rule.id) &&
		(selected.has(rule.id) || !saved.explicitSelection && defaults.has(rule.id)))
		.map(rule => [rule.id, rule]));
	for (const rule of saved.rules) {
		if (!isPreset(rule.id) || rules.has(rule.id)) rules.set(rule.id, rule);
	}
	for (const id of saved.disabled) {
		const rule = rules.get(id);
		if (rule) rules.set(id, { ...rule, enabled: false });
	}
	const ordered: DecorationRule[] = [];
	for (const id of saved.order) {
		const rule = rules.get(id);
		if (rule) { ordered.push(rule); rules.delete(id); }
	}
	return [...ordered, ...rules.values()];
}

function saveRules(next: readonly DecorationRule[], previous = initial): SavedSchedule {
	const ids = new Set(next.map(rule => rule.id));
	const absent = (id: string) => isPreset(id) && !presets.has(id);
	const hidden = previous.hidden.filter(absent);
	for (const rule of defaultPresets) if (!ids.has(rule.id)) hidden.push(rule.id);
	const stored = previous.rules.filter(rule => absent(rule.id));
	const disabled = previous.disabled.filter(absent);
	for (const rule of next) {
		const preset = presets.get(rule.id);
		if (!preset) {
			stored.push(rule);
			continue;
		}
		if (!rule.enabled) disabled.push(rule.id);
		if (rule.effect !== preset.effect || rule.dateRange || !sameDecorationSchedule(preset.schedule, rule.schedule)) {
			stored.push({ ...rule, enabled: true });
		}
	}
	// Keep positions and overrides for packs absent in this build.
	const order: string[] = [];
	const visible = next.map(rule => rule.id);
	let index = 0;
	for (const id of previous.order) {
		if (absent(id)) order.push(id);
		else if (ids.has(id) && index < visible.length) order.push(visible[index++]);
	}
	order.push(...visible.slice(index));
	return { rules: stored, order, hidden, disabled, ...(previous.explicitSelection && { explicitSelection: true }) };
}

const legacyHolidays = new Map([
	['new-year', 'fireworks'], ['labour-day', 'harbour-shift'], ['mid-autumn', 'osmanthus-moon'],
	['memorial-day', 'memorial-day'], ['national-day', 'vermilion-tower'], ['christmas', 'winter-village']
]);

function migrate(value: unknown): SavedSchedule {
	const old = normalizeDecorationRules(value);
	const reserved = new Set(old.map(rule => rule.id));
	let snowId = 0;
	let stock = old.length === legacyHolidays.size;
	const next: DecorationRule[] = [];
	for (const rule of old) {
		const holiday = rule.id.startsWith('holiday-') ? rule.id.slice('holiday-'.length) : '';
		const presetEffect = legacyHolidays.get(holiday);
		const id = presetEffect ? presetRuleId(presetEffect, holiday === 'memorial-day' ? 'national-memorial' : holiday) : rule.id;
		const original = presetEffect !== undefined && rule.effect === holiday && !rule.dateRange &&
			rule.schedule.mode === 'holiday' && rule.schedule.holiday === holiday;
		stock &&= original && rule.enabled;
		const migrated = { ...rule, id, effect: legacyHolidays.get(rule.effect) ?? rule.effect };
		next.push(migrated);
		if (rule.effect === 'christmas') {
			// The old Christmas scene included its own snowfall, even on a user-defined date.
			let id = presetRuleId('snowfall', 'christmas');
			if (holiday !== 'christmas') {
				do { id = `legacy-snow-${++snowId}`; } while (reserved.has(id));
				reserved.add(id);
			}
			next.push({ ...migrated, id, effect: 'snowfall' });
		}
	}
	// Untouched stock schedules follow the installed defaults, including later pack updates.
	if (stock) return { ...initial, order: next.map(rule => rule.id) };
	return saveRules(next, { ...initial, explicitSelection: true });
}

function readSaved(storage: Pick<Storage, 'getItem'>, migrated?: (saved: SavedSchedule) => void): SavedSchedule {
	try {
		const current = storage.getItem(decorationStorageKey);
		const stored = current ?? storage.getItem(previousCalendarKey);
		if (stored !== null) {
			const saved = JSON.parse(stored);
			if (!saved || !Array.isArray(saved.rules) || !Array.isArray(saved.hidden) || !Array.isArray(saved.order)) return suppressed();
			const converted: SavedSchedule = {
				rules: normalizeDecorationRules(saved.rules), order: readIds(saved.order, isRuleId),
				hidden: readIds(saved.hidden, isPreset), disabled: readIds(saved.disabled, isPreset),
				...(saved.explicitSelection === true && { explicitSelection: true })
			};
			if (current === null) migrated?.(converted);
			return converted;
		}
		const previous = storage.getItem(previousKey);
		let entries: unknown;
		if (previous !== null) entries = JSON.parse(previous);
		else {
			const appearance = JSON.parse(storage.getItem(appearanceStorageKey) ?? '{}');
			if (Array.isArray(appearance?.decorationRules)) entries = appearance.decorationRules;
			else if (appearance?.decoration) entries = [{ ...appearance.decoration, id: 'legacy', enabled: true }];
			else return initial;
		}
		const saved = migrate(entries);
		migrated?.(saved);
		return saved;
	} catch {
		return suppressed();
	}
}

export function readDecorationRules(storage: Pick<Storage, 'getItem'>): readonly DecorationRule[] {
	return resolve(readSaved(storage));
}

function persist(saved: SavedSchedule) {
	try { window.localStorage.setItem(decorationStorageKey, JSON.stringify(saved)); }
	catch { /* Keep the in-memory preference. */ }
}

function browserSchedule(writeMigration = false): SavedSchedule {
	try { return readSaved(window.localStorage, writeMigration ? persist : undefined); }
	catch { return suppressed(); }
}

let saved = browserSchedule();
let snapshot: { runtime: DecorationRuntime | null; rules: readonly DecorationRule[] } = {
	runtime: bundledDecorationRuntime, rules: resolve(saved)
};
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };

export const decorationSnapshot = () => snapshot.rules;
export const decorationState = () => snapshot;

export function subscribeDecoration(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function initDecorationPreferences(): () => void {
	const sync = () => {
		saved = browserSchedule(snapshot.runtime !== null);
		snapshot = { ...snapshot, rules: resolve(saved) };
		emit();
	};
	const changed = (event: StorageEvent) => {
		if (event.key === decorationStorageKey || event.key === null) sync();
	};
	window.addEventListener('storage', changed);
	sync();
	return () => window.removeEventListener('storage', changed);
}

let runtimeSelection: Promise<void> | undefined;

export function initDecorationRuntime(load = loadDecorationRuntime) {
	if (runtimeSelection) return runtimeSelection;
	snapshot = { ...snapshot, runtime: null };
	runtimeSelection = load().then(runtime => {
		if (runtime && runtime !== bundledDecorationRuntime) {
			allPresets = presetRules(runtime.effects, true);
			defaultPresets = presetRules(runtime.effects);
			presets = new Map(allPresets.map(rule => [rule.id, rule]));
			defaults = new Set(defaultPresets.map(rule => rule.id));
		}
		saved = browserSchedule(runtime !== null);
		snapshot = { runtime, rules: resolve(saved) };
		emit();
	});
	emit();
	return runtimeSelection;
}

export function updateDecorationRules(update: (current: readonly DecorationRule[]) => readonly DecorationRule[]): void {
	const next = update(snapshot.rules);
	if (next === snapshot.rules) return;
	saved = saveRules(normalizeDecorationRules(next), saved);
	snapshot = { ...snapshot, rules: resolve(saved) };
	persist(saved);
	emit();
}
