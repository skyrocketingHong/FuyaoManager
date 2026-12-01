import type { ContentCounts } from '../lib/api/content';
import { t, type MessageKey } from '../lib/i18n/index';
import NumericReadout from './NumericReadout';

const counters: (keyof ContentCounts)[] = ['posts', 'albums', 'photos', 'places', 'friends'];
export default function ContentStatistics({ counts }: { counts: ContentCounts }) {
	return (
		<dl className="fact-grid">
			{counters.map((key) => (
				<NumericReadout key={key} label={t(`content.count.${key}` as MessageKey)} value={counts[key]} />
			))}
		</dl>
	);
}
