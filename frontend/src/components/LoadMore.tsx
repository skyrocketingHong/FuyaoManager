import { useEffect, type RefObject } from 'react';
import { Button, Spin, Typography, type TableRef } from 'antd';
import { t } from '../lib/i18n/index';

export type LoadMoreControls = {
	active: boolean;
	loading: boolean;
	onLoad: () => void;
};

type LoadMoreProps = LoadMoreControls & {
	tableRef: RefObject<TableRef | null>;
	rows: readonly object[] | undefined;
};

/**
 * Reaching the last loaded row loads the next batch. The footer follows Ant
 * Design's infinite-loading example for `Listy`: one area of fixed height
 * that shows a small `Spin` while loading and a secondary hint otherwise, so
 * the table below never jumps between the two states. A browser without
 * IntersectionObserver gets the button in the same place.
 */
export default function LoadMore({ active, loading, onLoad, tableRef, rows }: LoadMoreProps) {
	const automatic = typeof IntersectionObserver !== 'undefined';
	useEffect(() => {
		if (!automatic || !active || loading || !rows?.length) return;
		const lastRow = tableRef.current?.nativeElement.querySelector('tbody > tr[data-row-key]:last-of-type');
		if (!lastRow) return;
		let observing = true;
		const observer = new IntersectionObserver((entries) => {
			if (!observing || !entries.some((entry) => entry.isIntersecting)) return;
			stop();
			onLoad();
		}, { rootMargin: '200px 0px' });
		function stop() {
			if (!observing) return;
			observing = false;
			observer.disconnect();
		}
		observer.observe(lastRow);
		return stop;
	}, [automatic, active, loading, onLoad, tableRef, rows]);
	if (!rows?.length) return null;
	const count = rows.length;
	return (
		<div className="table-load-more" role="status" aria-live="polite">
			{loading ? (
				<>
					<Spin size="small" />
					<span className="sr-only">{t('common.loading')}</span>
				</>
			) : automatic || !active ? (
				<Typography.Text type="secondary">
					{t(active ? 'common.loadedCount' : 'common.allLoaded', { count })}
				</Typography.Text>
			) : (
				<Button onClick={onLoad}>{t('common.loadMore')}</Button>
			)}
		</div>
	);
}
