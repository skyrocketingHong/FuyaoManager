import type { ReactNode, Ref } from 'react';
import { Panel as LibraryPanel, TablePanel as LibraryTablePanel } from 'fuyao-web-ui/cards';
import { t } from '../lib/i18n/index';

type PanelHeadingProps = {
	title?: ReactNode;
	tags?: ReactNode;
	actions?: ReactNode;
};

export function Panel({
	title,
	tags,
	actions,
	flush,
	loading,
	className,
	children
}: PanelHeadingProps & {
	flush?: boolean;
	loading?: boolean;
	className?: string;
	children: ReactNode;
}) {
	return (
		<LibraryPanel layout="classic" title={title} tags={tags} actions={actions} flush={flush}
			loading={loading} loadingLabel={t('common.loading')} className={className}>
			{children}
		</LibraryPanel>
	);
}

export function TablePanel({
	title,
	actions,
	tags,
	className,
	contentRef,
	children
}: PanelHeadingProps & {
	className?: string;
	contentRef?: Ref<HTMLDivElement>;
	children: ReactNode;
}) {
	return (
		<LibraryTablePanel layout="classic" title={title} tags={tags} actions={actions}
			className={className} contentRef={contentRef}>
			{children}
		</LibraryTablePanel>
	);
}
