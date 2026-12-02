// The bundled effects supply their own holiday occurrences, as in robot-platform accea6b0.
import type { MessageKey } from '../i18n/index';
import type { CalendarInterval } from '../time/calendarInterval';
import type { DecorationRule } from './decorationSchedule';

type KeySuffix<Key extends string, Prefix extends string> = Key extends `${Prefix}${infer Tail}` ? Tail : never;
export type DecorationEffectId = KeySuffix<MessageKey, 'decoration.effect.'>;
type HolidayKey = KeySuffix<MessageKey, 'decoration.holiday.'>;

export type DecorationPack = readonly {
	id: DecorationEffectId;
	presets: readonly (readonly [holiday: HolidayKey, calendar: CalendarInterval['calendar'], start: string, days?: number])[];
}[];

export type DecorationPreset = { id: string; label: `decoration.holiday.${HolidayKey}`; schedule: CalendarInterval };
export type DecorationEffect = { id: DecorationEffectId; label: `decoration.effect.${DecorationEffectId}`; presets: readonly DecorationPreset[] };

const packs = import.meta.glob<DecorationPack>('./decorationPacks/*.ts', { eager: true, import: 'default' });

export const decorationEffects: readonly DecorationEffect[] = Object.keys(packs).sort().flatMap(path =>
	packs[path].map(({ id, presets }): DecorationEffect => ({
		id, label: `decoration.effect.${id}`,
		presets: presets.map(([holiday, calendar, start, days = 1]) => ({
			id: holiday, label: `decoration.holiday.${holiday}`,
			schedule: { mode: 'calendar', calendar, start, days, repeat: 'yearly' }
		}))
	}))
);

export function presetRuleId(effect: string, preset: string): string {
	return `preset:${effect}:${preset}`;
}

export const holidayRules: readonly DecorationRule[] = decorationEffects.flatMap(effect => effect.presets.map(preset => ({
	id: presetRuleId(effect.id, preset.id), effect: effect.id, enabled: true, schedule: preset.schedule
})));
