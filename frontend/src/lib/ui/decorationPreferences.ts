import { allPresetRules, holidayRules, presetRules } from './decorationCatalog';
import { bundledDecorationRuntime, loadDecorationRuntime, type DecorationRuntime } from './decorationRuntime';
import {
	normalizeDecorationDateRange, normalizeDecorationSchedule, sameDecorationSchedule, type DecorationRule
} from 'fuyao-decorations/schedule';
import { normalizeManualDecorationItems, type ManualDecorationItem } from 'fuyao-decorations/display';

export const decorationStorageKey = 'fuyao-manager-decoration:v4';
let allPresets = allPresetRules;
let defaultPresets = holidayRules;
let presets = new Map(allPresetRules.map(rule => [rule.id, rule]));
let defaults = new Set(holidayRules.map(rule => rule.id));
const emptyRules: readonly DecorationRule[] = [];
const token = '[a-z][a-z0-9]*(?:-[a-z0-9]+)*';
const effectId = new RegExp(`^${token}$`);
const presetId = new RegExp(`^preset:${token}:${token}$`);
const isPreset = (id: unknown): id is string => typeof id === 'string' && id.length <= 136 && presetId.test(id);
const isRuleId = (id: unknown): id is string => typeof id === 'string' && (/^[\w-]{1,80}$/.test(id) || isPreset(id));

export function normalizeDecorationRules(value: unknown): readonly DecorationRule[] {
	if (!Array.isArray(value)) return emptyRules;
	const rules = new Map<string, DecorationRule>();
	for (const entry of value) {
		if (!entry || typeof entry !== 'object') continue;
		const { id, effect, enabled, schedule, dateRange } = entry as Record<string, unknown>;
		if (!isRuleId(id) || rules.has(id) || typeof effect !== 'string' || effect.length > 64 ||
			!effectId.test(effect) || typeof enabled !== 'boolean') continue;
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

type SavedSchedule = {
	rules: readonly DecorationRule[];
	order: string[];
	hidden: string[];
	disabled: string[];
	scheduleEnabled: boolean;
	manualEnabled: boolean;
	manualItems: ManualDecorationItem[];
};
const initial: SavedSchedule = {
	rules: [], order: [], hidden: [], disabled: [], scheduleEnabled: true, manualEnabled: false, manualItems: []
};
const suppressed = (): SavedSchedule => ({ ...initial, hidden: [...defaults] });

function readIds(value: unknown, valid: (id: unknown) => id is string): string[] {
	return Array.isArray(value) ? [...new Set(value.filter(valid))] : [];
}

function resolve(saved: SavedSchedule): readonly DecorationRule[] {
	const selected = new Set(saved.order);
	const rules = new Map(allPresets.filter(rule => !saved.hidden.includes(rule.id) &&
		(selected.has(rule.id) || defaults.has(rule.id)))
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

function saveRules(next: readonly DecorationRule[], previous: SavedSchedule): SavedSchedule {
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
	return {
		rules: stored, order, hidden, disabled,
		scheduleEnabled: previous.scheduleEnabled, manualEnabled: previous.manualEnabled, manualItems: previous.manualItems
	};
}

function displayFields(saved: SavedSchedule) {
	return {
		scheduleEnabled: saved.scheduleEnabled, manualEnabled: saved.manualEnabled, manualItems: saved.manualItems
	};
}

function sameDisplayFields(a: ReturnType<typeof displayFields>, b: ReturnType<typeof displayFields>): boolean {
	return a.scheduleEnabled === b.scheduleEnabled && a.manualEnabled === b.manualEnabled &&
		a.manualItems.length === b.manualItems.length && a.manualItems.every((item, index) => {
			const other = b.manualItems[index];
			return item.id === other.id && item.effect === other.effect && item.enabled === other.enabled;
		});
}

function readSaved(storage: Pick<Storage, 'getItem'>): SavedSchedule {
	try {
		const current = storage.getItem(decorationStorageKey);
		if (current === null) return initial;
		const saved = JSON.parse(current);
		if (!saved || !Array.isArray(saved.rules) || !Array.isArray(saved.hidden) || !Array.isArray(saved.order)) return suppressed();
		return {
			rules: normalizeDecorationRules(saved.rules), order: readIds(saved.order, isRuleId),
			hidden: readIds(saved.hidden, isPreset), disabled: readIds(saved.disabled, isPreset),
			scheduleEnabled: saved.scheduleEnabled !== false, manualEnabled: saved.manualEnabled === true,
			manualItems: normalizeManualDecorationItems(saved.manualItems)
		};
	} catch {
		return suppressed();
	}
}

export function readDecorationRules(storage: Pick<Storage, 'getItem'>): readonly DecorationRule[] {
	return resolve(readSaved(storage));
}

function persist(saved: SavedSchedule) {
	const record: Record<string, unknown> = { rules: saved.rules, order: saved.order, hidden: saved.hidden, disabled: saved.disabled };
	if (!saved.scheduleEnabled) record.scheduleEnabled = false;
	if (saved.manualEnabled) record.manualEnabled = true;
	if (saved.manualItems.length) record.manualItems = saved.manualItems;
	try { window.localStorage.setItem(decorationStorageKey, JSON.stringify(record)); }
	catch { /* Keep the in-memory preference. */ }
}

function browserSchedule(): SavedSchedule {
	try { return readSaved(window.localStorage); }
	catch { return suppressed(); }
}

let saved = browserSchedule();
let snapshot: { runtime: DecorationRuntime | null; rules: readonly DecorationRule[] } & ReturnType<typeof displayFields> = {
	runtime: bundledDecorationRuntime, rules: resolve(saved), ...displayFields(saved)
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
		saved = browserSchedule();
		snapshot = { ...snapshot, rules: resolve(saved), ...displayFields(saved) };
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
		saved = browserSchedule();
		snapshot = { ...snapshot, runtime, rules: resolve(saved), ...displayFields(saved) };
		emit();
	});
	emit();
	return runtimeSelection;
}

export function updateDecorationRules(update: (current: readonly DecorationRule[]) => readonly DecorationRule[]): void {
	const next = update(snapshot.rules);
	if (next === snapshot.rules) return;
	saved = saveRules(normalizeDecorationRules(next), saved);
	snapshot = { ...snapshot, rules: resolve(saved), ...displayFields(saved) };
	persist(saved);
	emit();
}

export function updateDecorationDisplay(fields: Partial<Pick<SavedSchedule, 'scheduleEnabled' | 'manualEnabled' | 'manualItems'>>): void {
	const next: SavedSchedule = {
		...saved,
		scheduleEnabled: fields.scheduleEnabled ?? saved.scheduleEnabled,
		manualEnabled: fields.manualEnabled ?? saved.manualEnabled,
		manualItems: fields.manualItems !== undefined ? normalizeManualDecorationItems(fields.manualItems) : saved.manualItems
	};
	if (sameDisplayFields(displayFields(saved), displayFields(next))) return;
	saved = next;
	snapshot = { ...snapshot, ...displayFields(saved) };
	persist(saved);
	emit();
}

export function missingDecorationPresets(current: readonly DecorationRule[], available: readonly DecorationRule[]) {
	return available.filter(preset => !current.some(rule => rule.id === preset.id ||
		(!rule.dateRange && rule.effect === preset.effect && sameDecorationSchedule(rule.schedule, preset.schedule))));
}

export function resetDecorationRules(available = allPresets): void {
	updateDecorationRules(current => {
		const missing = missingDecorationPresets(current, available);
		return missing.length ? [...current, ...missing] : current;
	});
}
