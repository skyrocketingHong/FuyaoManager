import './holiday-scenes.css';
import './season-motion.css';
import './solar-motion.css';
import { SeasonalScene } from './SeasonalSceneLayer';
import { isSeasonalEffect } from './seasonalScene';

// Original artwork from robot-platform/modules/decoration.festivals (accea6b0).
const illustrations = import.meta.glob<string>('./scenes/*.svg', {
	eager: true, query: '?url&no-inline', import: 'default'
});

export function HolidayScene({ effect }: { effect: string }) {
	const src = illustrations[`./scenes/${effect}.svg`];
	if (!src) return null;
	if (isSeasonalEffect(effect)) return <SeasonalScene effect={effect} src={src} />;
	if (effect === 'santa-flight') return <div className="santa-flight"><img src={src} alt="" draggable={false} /></div>;
	if (effect.startsWith('solar-')) return <div className="solar-term-scene">
		<img className="term-still" src={src} alt="" draggable={false} />
		<img className="term-base" src={`${src}#svgView(viewBox(360,0,360,155))`} alt="" draggable={false} hidden />
		<img className="term-detail" src={`${src}#svgView(viewBox(720,0,360,155))`} alt="" draggable={false} hidden />
	</div>;
	return <div className="holiday-scene">
		<img src={src} alt="" draggable={false} />
		<img className="holiday-detail" src={src} alt="" draggable={false} hidden />
	</div>;
}
