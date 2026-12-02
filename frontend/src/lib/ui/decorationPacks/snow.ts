// Occurrence from robot-platform/modules/decoration.snow/assets/decorations.json (accea6b0).
import type { DecorationPack } from '../decorationCatalog';

export default [
	{ id: 'snowfall', presets: [
		['christmas'],
		{ id: 'winter', label: 'decoration.preset.winter', schedule: { mode: 'period', period: 'winter' }, default: false }
	] }
] as const satisfies DecorationPack;
