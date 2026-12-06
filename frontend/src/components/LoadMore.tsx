import { useLayoutEffect, useRef } from 'react';
import { Button, Spin } from 'antd';
import { t } from '../lib/i18n/index';

export type LoadMoreControls = {
	active: boolean;
	loading: boolean;
	onLoad: () => void;
};

type LoadMoreProps = LoadMoreControls & {
	rows: readonly object[] | undefined;
};

/**
 * The footer under a batched list: a "Load more" button while a further
 * batch exists, a small indicator while one loads, and a count once the
 * last batch is in. The three states share one height, so the list does not
 * jump between them, and nothing loads on its own: reaching the end of the
 * list is the reader's cue to ask for the next batch.
 */
export default function LoadMore({ active, loading, onLoad, rows }: LoadMoreProps) {
	const footer = useRef<HTMLDivElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const restoreFocus = useRef(false);
	useLayoutEffect(() => {
		if (loading || !restoreFocus.current) return;
		restoreFocus.current = false;
		if (document.activeElement === document.body) (button.current ?? footer.current)?.focus({ preventScroll: true });
	}, [active, loading, rows?.length]);

	if (!rows?.length) return null;
	return (
		<div className="table-load-more" role="status" aria-live="polite" ref={footer} tabIndex={-1}>
			{loading ? (
				<>
					<Spin size="small" />
					<span className="sr-only">{t('common.loading')}</span>
				</>
			) : active ? (
				<Button size="small" ref={button} onClick={(event) => {
					restoreFocus.current = document.activeElement === event.currentTarget;
					onLoad();
				}}>
					{t('common.loadMore')}
				</Button>
			) : (
				<span className="table-load-more-count">
					{t('common.allLoaded', { count: rows.length })}
				</span>
			)}
		</div>
	);
}
