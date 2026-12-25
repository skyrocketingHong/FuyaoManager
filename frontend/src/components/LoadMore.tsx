import { LoadMore as LibraryLoadMore } from 'fuyao-web-ui/tables';
import type { LoadMoreControls } from 'fuyao-web-ui/tables';
import { t } from '../lib/i18n/index';

export type { LoadMoreControls };

export default function LoadMore({
	active,
	loading,
	onLoad,
	rows
}: LoadMoreControls & { rows?: readonly object[] }) {
	return (
		<LibraryLoadMore
			active={active}
			loading={loading}
			onLoad={onLoad}
			rows={rows}
			labels={{
				loading: t('common.loading'),
				loadMore: t('common.loadMore'),
				allLoaded: (count) => t('common.allLoaded', { count })
			}}
		/>
	);
}
