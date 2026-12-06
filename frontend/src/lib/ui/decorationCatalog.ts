import { decorationPacks, type DecorationEffect, type DecorationPreset } from 'fuyao-decorations/catalog';
import type { DecorationRule } from 'fuyao-decorations/schedule';
import { hasMessage, t } from '../i18n/index';

export type { DecorationEffect } from 'fuyao-decorations/catalog';
export const decorationEffects: readonly DecorationEffect[] = decorationPacks.flatMap(pack => pack.effects);

export function effectLabel(effect: DecorationEffect): string {
	const key = effect.id.startsWith('solar-') ? `decoration.solarTerm.${effect.id.slice(6)}` : `decoration.effect.${effect.id}`;
	return hasMessage(key) ? t(key) : effect.label;
}

export function presetLabel(preset: DecorationPreset): string {
	const kind = preset.schedule.mode;
	const group = kind === 'solar-term' ? 'solarTerm' : kind === 'calendar' || kind === 'holiday' ? 'holiday' : 'preset';
	const key = `decoration.${group}.${preset.id}`;
	return hasMessage(key) ? t(key) : preset.label;
}

export function presetRuleId(effect: string, preset: string): string {
	return `preset:${effect}:${preset}`;
}

export function presetRules(effects: readonly DecorationEffect[], includeOptional = false): readonly DecorationRule[] {
	return effects.flatMap(effect => (effect.presets ?? []).filter(preset => includeOptional || preset.default !== false).map(preset => ({
		id: presetRuleId(effect.id, preset.id), effect: effect.id, enabled: true, schedule: preset.schedule
	})));
}

export const holidayRules = presetRules(decorationEffects);
export const allPresetRules = presetRules(decorationEffects, true);
