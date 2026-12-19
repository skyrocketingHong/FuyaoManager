// Reused from robot-platform libraries/ui-sdk/src and libraries/ui/DialogTitle.tsx.
import './metadata.css';
import type { ReactNode } from 'react';

/** Whether a node renders content. Empty values take no slot in metadata lines. */
function present(node: ReactNode) {
	return !(node === null || node === undefined || node === false || node === '');
}

/** Keeps the source index of each present node so sibling keys stay stable when one appears or clears. */
function presentNodes(nodes: ReadonlyArray<ReactNode>) {
	return nodes.flatMap((node, index) => (present(node) ? [[node, index] as const] : []));
}

export type InlineMetaProps = {
	/** Peer metadata values, such as a resolution and a frame rate. Empty values take no slot. */
	items: ReadonlyArray<ReactNode>;
	/**
	 * line draws a thin rule between values and clips the rule at the start of a wrapped line.
	 * space keeps gaps only; use it when a value holds a link, button or other focusable control.
	 */
	separator?: 'line' | 'space';
	className?: string;
};

/**
 * One row of peer metadata. Separators are drawn in CSS, so no separator character is read
 * aloud; copied text keeps plain spaces between values. The line variant takes a full row.
 */
export function InlineMeta({ items, separator = 'line', className }: InlineMetaProps) {
	const shown = presentNodes(items);
	if (!shown.length) return null;
	const nodes: ReactNode[] = [];
	for (const [position, [item, index]] of shown.entries()) {
		if (position) nodes.push(' ');
		nodes.push(
			<span className="inline-meta-item" key={index}>
				{item}
			</span>
		);
	}
	const classes = ['inline-meta', separator === 'space' && 'inline-meta--space', className]
		.filter(Boolean)
		.join(' ');
	return separator === 'space' ? (
		<span className={classes}>{nodes}</span>
	) : (
		<span className={classes}>
			<span className="inline-meta-items">{nodes}</span>
		</span>
	);
}

export type OptionLabelProps = {
	/** Main name of the selected value. */
	primary: ReactNode;
	/** Secondary identity or scope, shown in the secondary text color. */
	secondary?: ReactNode;
	/** Status tag after the text, such as "暂不可用". */
	status?: ReactNode;
};

/**
 * Content for the value shown in a closed Select. The parts stay inline, so the control keeps
 * its own line height, wrapping and ellipsis.
 */
export function OptionLabel({ primary, secondary, status }: OptionLabelProps) {
	return (
		<span className="option-label">
			<span>{primary}</span>
			{present(secondary) && ' '}
			{present(secondary) && <span className="option-label-secondary">{secondary}</span>}
			{present(status) && ' '}
			{present(status) && <span className="option-label-status">{status}</span>}
		</span>
	);
}

export type OptionItemProps = {
	/** Main name. */
	primary: ReactNode;
	/** Secondary identity, such as a host ID, device ID or model. */
	secondary?: ReactNode;
	/** Sets the secondary identity in the monospace face. */
	mono?: boolean;
	/** Optional second line, such as the branch, job and date of a CI build. */
	description?: ReactNode;
	/** Status tag aligned to the end of the first line. */
	status?: ReactNode;
};

/** Content of a Select option: name, identity and status on the first line, optional details below. */
export function OptionItem({ primary, secondary, mono, description, status }: OptionItemProps) {
	return (
		<span className="option-item">
			<span className="option-item-main">
				<span className="option-item-leading">
					<span className="option-item-primary">{primary}</span>
					{present(secondary) && (
						<span className={mono ? 'option-item-secondary version-text' : 'option-item-secondary'}>
							{secondary}
						</span>
					)}
				</span>
				{present(status) && <span className="option-item-status">{status}</span>}
			</span>
			{present(description) && <span className="option-item-description">{description}</span>}
		</span>
	);
}

export type MetaStackProps = {
	/** First line: the status or action, which may hold tags. */
	primary: ReactNode;
	/** Second line: an explanation, consequence or time. Not rendered when empty. */
	secondary?: ReactNode;
	secondaryTone?: 'muted' | 'warning' | 'danger';
	className?: string;
};

/** A primary line with an optional secondary line, for details too long to sit beside the main text. */
export function MetaStack({
	primary,
	secondary,
	secondaryTone = 'muted',
	className
}: MetaStackProps) {
	const hasPrimary = present(primary),
		hasSecondary = present(secondary);
	if (!hasPrimary && !hasSecondary) return null;
	return (
		<span
			className={['meta-stack', className].filter(Boolean).join(' ')}
			data-secondary-tone={hasSecondary ? secondaryTone : undefined}
		>
			{hasPrimary && <span className="meta-stack-primary">{primary}</span>}
			{hasSecondary && <span className="meta-stack-secondary">{secondary}</span>}
		</span>
	);
}

export type DialogTitleProps = {
	/** Action or topic first, such as "编辑 CI 源" or "模块配置". */
	title: ReactNode;
	/** Name or identity of the target object. */
	subject?: ReactNode;
	/** Sets the subject in the monospace face when it is a file name, ID or version. */
	mono?: boolean;
	/** Moves a long subject to its own second line. */
	stacked?: boolean;
};

/** Shared title of a dialog, drawer or detail page: action or topic first, target object after it. */
export function DialogTitle({ title, subject, mono, stacked }: DialogTitleProps) {
	return (
		<span
			className={['dialog-title', stacked && 'dialog-title--stacked'].filter(Boolean).join(' ')}
		>
			<span className="dialog-title-title">{title}</span>
			{present(subject) && ' '}
			{present(subject) && (
				<span className={mono ? 'dialog-title-subject version-text' : 'dialog-title-subject'}>
					{subject}
				</span>
			)}
		</span>
	);
}
