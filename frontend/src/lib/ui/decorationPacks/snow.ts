// Seasonal schedules mirror robot-platform/modules/decoration.snow/assets/decorations.json.
import type { DecorationPack } from '../decorationCatalog';

export default [
	{ id: 'snowfall', presets: [
		['christmas'],
		{ id: 'winter', label: 'decoration.preset.winter', schedule: { mode: 'period', period: 'winter' }, default: false }
	] },
	{ id: 'spring-blossoms', presets: [
		{ id: 'spring', label: 'decoration.preset.spring', schedule: { mode: 'period', period: 'spring' } }
	] },
	{ id: 'summer-pond', presets: [
		{ id: 'summer', label: 'decoration.preset.summer', schedule: { mode: 'period', period: 'summer' } }
	] },
	{ id: 'autumn-leaves', presets: [
		{ id: 'autumn', label: 'decoration.preset.autumn', schedule: { mode: 'period', period: 'autumn' } }
	] }
] as const satisfies DecorationPack;
