import './holiday-scenes.css';
import './season-motion.css';
import { decorationSolarTerms } from '../../lib/ui/decorationSchedule';

// Original artwork from robot-platform/modules/decoration.festivals (accea6b0).
const illustrations = import.meta.glob<string>('./scenes/*.svg', {
	eager: true, query: '?url&no-inline', import: 'default'
});

const seasons = ['spring', 'summer', 'autumn', 'winter'] as const;

export function HolidayScene({ effect }: { effect: string }) {
	const src = illustrations[`./scenes/${effect}.svg`];
	if (!src) return null;
	if (effect === 'santa-flight') return <div className="santa-flight"><img src={src} alt="" draggable={false} /></div>;
	const term = decorationSolarTerms.findIndex(({ id }) => effect === `solar-${id}`);
	if (term >= 0) return <div className="solar-term-scene" data-season={seasons[Math.floor(term / 6)]}>
		<img src={src} alt="" draggable={false} />
	</div>;
	return <div className="holiday-scene">
		<img src={src} alt="" draggable={false} />
		<img className="holiday-detail" src={src} alt="" draggable={false} hidden />
	</div>;
}
