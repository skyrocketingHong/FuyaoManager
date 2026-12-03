// Occurrences from robot-platform/modules/decoration.festivals/assets/decorations.json (accea6b0).
import type { DecorationPack } from '../decorationCatalog';
import { decorationSolarTerms } from '../decorationSchedule';

export default [
	{ id: 'fireworks', presets: [
		['new-year'],
		['new-years-eve'],
		['spring-festival', 3],
		{ id: 'evening', label: 'decoration.preset.evening', schedule: { mode: 'daily', start: '18:00', end: '22:00' }, default: false }
	] },
	{ id: 'lantern-court', presets: [
		['spring-festival', 3],
		['lantern-festival']
	] },
	{ id: 'willow-rain', presets: [['qingming']] },
	{ id: 'harbour-shift', presets: [['labour-day', 2]] },
	{ id: 'dragon-regatta', presets: [['dragon-boat']] },
	{ id: 'osmanthus-moon', presets: [['mid-autumn']] },
	{ id: 'magpie-bridge', presets: [['qixi']] },
	{ id: 'chrysanthemum-ridge', presets: [['double-ninth']] },
	{ id: 'vermilion-tower', presets: [['national-day', 3]] },
	{ id: 'winter-village', presets: [
		['christmas'],
		{ id: 'winter', label: 'decoration.preset.winter', schedule: { mode: 'period', period: 'winter' }, default: false }
	] },
	{ id: 'memorial-day', presets: [['national-memorial']] },
	{ id: 'santa-flight', presets: [['christmas']] },
	...decorationSolarTerms.map(({ id }) => ({
		id: `solar-${id}` as const,
		label: `decoration.solarTerm.${id}` as const,
		presets: [{ id, label: `decoration.solarTerm.${id}` as const, schedule: { mode: 'solar-term' as const, term: id } }]
	}))
] as const satisfies DecorationPack;
