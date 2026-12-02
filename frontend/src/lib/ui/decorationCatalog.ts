// The bundled effects supply their own holiday occurrences, as in robot-platform accea6b0.
import type { MessageKey } from '../i18n/index';
import { decorationHolidays, type DecorationRule, type DecorationSchedule } from './decorationSchedule';

type KeySuffix<Key extends string, Prefix extends string> = Key extends `${Prefix}${infer Tail}` ? Tail : never;
export type DecorationEffectId = KeySuffix<MessageKey, 'decoration.effect.'>;
type HolidayKey = (typeof decorationHolidays)[number]['id'] | 'national-memorial';

type AnnualPreset = readonly [holiday: HolidayKey, days?: number];
export type DecorationPreset = { id: string; label: MessageKey; schedule: DecorationSchedule; default?: false };
export type DecorationPack = readonly {
	id: DecorationEffectId;
	presets: readonly (AnnualPreset | DecorationPreset)[];
}[];

export type DecorationEffect = { id: DecorationEffectId; label: `decoration.effect.${DecorationEffectId}`; presets: readonly DecorationPreset[] };

const packs = import.meta.glob<DecorationPack>('./decorationPacks/*.ts', { eager: true, import: 'default' });

export const decorationEffects: readonly DecorationEffect[] = Object.keys(packs).sort().flatMap(path =>
	packs[path].map(({ id, presets }): DecorationEffect => ({
		id, label: `decoration.effect.${id}`,
		presets: presets.map((preset): DecorationPreset => {
			if ('schedule' in preset) return preset;
			const [holiday, days = 1] = preset;
			const sourceId = holiday === 'national-memorial' ? 'memorial-day' : holiday;
			const { calendar, start } = decorationHolidays.find(item => item.id === sourceId)!;
			return { id: holiday, label: `decoration.holiday.${holiday}`,
				schedule: { mode: 'calendar', calendar, start, days, repeat: 'yearly' } };
		})
	}))
);

export function presetRuleId(effect: string, preset: string): string {
	return `preset:${effect}:${preset}`;
}

export function presetRules(effects: readonly DecorationEffect[], includeOptional = false): readonly DecorationRule[] {
	return effects.flatMap(effect => effect.presets.filter(preset => includeOptional || preset.default !== false).map(preset => ({
		id: presetRuleId(effect.id, preset.id), effect: effect.id, enabled: true, schedule: preset.schedule
	})));
}

export const holidayRules = presetRules(decorationEffects);
export const allPresetRules = presetRules(decorationEffects, true);
