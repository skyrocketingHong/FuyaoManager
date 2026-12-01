export function ProgressiveBlur({ edge }: { edge: 'top' | 'bottom' }) {
	return <span className="scroll-edge-blur" data-edge={edge} aria-hidden="true" />;
}
