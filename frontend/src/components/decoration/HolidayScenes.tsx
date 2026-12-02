import './holiday-scenes.css';

// Original artwork from robot-platform/modules/decoration.festivals (accea6b0).
const illustrations = import.meta.glob<string>('./scenes/*.svg', {
	eager: true, query: '?url&no-inline', import: 'default'
});

export function HolidayScene({ effect }: { effect: string }) {
	const src = illustrations[`./scenes/${effect}.svg`];
	if (!src) return null;
	return <div className="holiday-scene">
		<img src={src} alt="" draggable={false} />
		{effect === 'fireworks' && <><i /><i /><i /></>}
	</div>;
}
