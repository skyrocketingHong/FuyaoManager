// robot-platform/libraries/ui/ProgressiveBlur.tsx (read-only reference): the
// window edge blurs through stacked backdrop layers, each masked to a
// narrower band nearer the edge, so content keeps its pixels and events.
export function ProgressiveBlur({ edge, className }: { edge: 'top' | 'bottom'; className: string }) {
	return (
		<span className={`progressive-blur ${className}`} data-edge={edge} aria-hidden="true">
			<span />
			<span />
			<span />
			<span />
			<span />
		</span>
	);
}
