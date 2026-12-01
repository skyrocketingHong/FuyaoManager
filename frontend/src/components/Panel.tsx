/**
 * Panel and TablePanel: the two content surfaces of the console. Panel is
 * the standard card (title + optional tags + body); TablePanel is for
 * standalone lists — its content area supplies the list's outer frame
 * around the heading, the table and its pagination or load-more control,
 * so the heading sits inside the frame (robot-platform libraries/ui/Panel.tsx)
 * and pins with the table header when the list scrolls under the top bar. The table section carries an aria-labelledby binding for
 * its header (ported from the robot platform's libraries/ui/Panel.tsx,
 * read-only reference) — no workspace grid rounding, which belongs to that
 * platform's 16:9 stage.
 */
import { useCallback, useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode, Ref, RefObject } from 'react';
import { Card } from 'antd';
import PageLoading from './PageLoading';

/** Publishes the list heading's block (its height plus the margin below it)
 * as --panel-heading-block on the frame, so the column header pins right
 * below the pinned heading (robot-platform libraries/ui/Panel.tsx). */
function usePanelHeadingBlock(frame: RefObject<HTMLDivElement | null>, hasHeading: boolean) {
	useLayoutEffect(() => {
		const content = frame.current;
		if (!content || !hasHeading) return;
		const heading = content.querySelector<HTMLElement>(':scope > .panel-heading');
		if (!heading) return;
		const measure = () => {
			const margin = parseFloat(getComputedStyle(heading).marginBottom) || 0;
			content.style.setProperty('--panel-heading-block', `${heading.offsetHeight + margin}px`);
		};
		measure();
		if (typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(measure);
		observer.observe(heading);
		return () => {
			observer.disconnect();
			content.style.removeProperty('--panel-heading-block');
		};
	}, [frame, hasHeading]);
}

type PanelHeadingProps = {
	title?: ReactNode;
	tags?: ReactNode;
	actions?: ReactNode;
};

function PanelHeading({ title, titleId, tags, actions }: PanelHeadingProps & { titleId: string }) {
	if (!title && !tags && !actions) return null;
	return (
		<div className="panel-heading">
			{title && <h2 id={titleId}>{title}</h2>}
			{tags && <span className="tag-group">{tags}</span>}
			{actions && <div className="panel-actions control-group">{actions}</div>}
		</div>
	);
}

export function Panel({
	title,
	tags,
	actions,
	flush,
	loading,
	className,
	children
}: PanelHeadingProps & {
	/** Flush bodies skip the default padding (tables, code blocks). */
	flush?: boolean;
	loading?: boolean;
	className?: string;
	children: ReactNode;
}) {
	const titleId = useId();
	const body = loading ? <PageLoading spec="section" /> : children;
	return (
		<Card
			className={['panel', flush ? 'panel--flush' : '', className ?? ''].filter(Boolean).join(' ')}
			classNames={{ header: 'panel-card-head', title: 'panel-card-title', body: 'panel-card-body' }}
			title={
				title || tags || actions ? (
					<PanelHeading title={title} titleId={titleId} tags={tags} actions={actions} />
				) : undefined
			}
			role={title ? 'region' : undefined}
			aria-labelledby={title ? titleId : undefined}
			variant="outlined"
		>
			{flush ? body : <div className="panel-body">{body}</div>}
		</Card>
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
	const titleId = useId();
	const frame = useRef<HTMLDivElement>(null);
	usePanelHeadingBlock(frame, Boolean(title || tags || actions));
	// The page's ref (reorder lists) and the heading measurement share one node.
	const setFrame = useCallback(
		(node: HTMLDivElement | null) => {
			frame.current = node;
			if (typeof contentRef === 'function') contentRef(node);
			else if (contentRef) contentRef.current = node;
		},
		[contentRef]
	);
	return (
		<section
			className={['panel', 'panel--table', 'table-panel', className].filter(Boolean).join(' ')}
			data-card-template="table"
			aria-labelledby={title ? titleId : undefined}
		>
			<div className="table-panel-content" ref={setFrame}>
			<PanelHeading title={title} titleId={titleId} tags={tags} actions={actions} />
			{children}
		</div>
	</section>
	);
}
