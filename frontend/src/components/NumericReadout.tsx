// A labelled numeric value for use inside a definition list.
export default function NumericReadout({ label, value }: { label: string; value?: number | null }) {
	return (
		<div>
			<dt>{label}</dt>
			<dd className="numeric-readout">{value ?? '—'}</dd>
		</div>
	);
}
