// Occurrences from robot-platform/modules/decoration.festivals/assets/decorations.json (accea6b0).
import type { DecorationPack } from '../decorationCatalog';

export default [
	{ id: 'fireworks', presets: [
		['new-year', 'gregorian', '2020-01-01'],
		['new-years-eve', 'lunar', '2020-eve'],
		['spring-festival', 'lunar', '2020-01-01', 3]
	] },
	{ id: 'lantern-court', presets: [
		['spring-festival', 'lunar', '2020-01-01', 3],
		['lantern-festival', 'lunar', '2020-01-15']
	] },
	{ id: 'willow-rain', presets: [['qingming', 'gregorian', '2020-qingming']] },
	{ id: 'harbour-shift', presets: [['labour-day', 'gregorian', '2020-05-01', 2]] },
	{ id: 'dragon-regatta', presets: [['dragon-boat', 'lunar', '2020-05-05']] },
	{ id: 'osmanthus-moon', presets: [['mid-autumn', 'lunar', '2020-08-15']] },
	{ id: 'magpie-bridge', presets: [['qixi', 'lunar', '2020-07-07']] },
	{ id: 'chrysanthemum-ridge', presets: [['double-ninth', 'lunar', '2020-09-09']] },
	{ id: 'vermilion-tower', presets: [['national-day', 'gregorian', '2020-10-01', 3]] },
	{ id: 'winter-village', presets: [['christmas', 'gregorian', '2020-12-25']] },
	{ id: 'memorial-day', presets: [['national-memorial', 'gregorian', '2020-12-13']] }
] as const satisfies DecorationPack;
