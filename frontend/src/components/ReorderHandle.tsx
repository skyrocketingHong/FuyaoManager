import { useRef, useState } from 'react';
import { Button, Dropdown } from 'antd';
import { t } from '../lib/i18n/index';
import type { useReorder } from '../lib/ui/useReorder';
import Icon from './icons/Icon';

type Reorder = ReturnType<typeof useReorder>;

export function ReorderHandle({ reorder, name, index, total }: {
	reorder: Reorder;
	name: string;
	index: number;
	total: number;
}) {
	const [open, setOpen] = useState(false);
	const handle = useRef<HTMLButtonElement>(null);
	return (
		<Dropdown
			trigger={['click']}
			placement="bottomRight"
			autoFocus
			open={open}
			styles={{ menu: { maxBlockSize: 'min(60vh, 20rem)', overflowY: 'auto' } }}
			onOpenChange={(next) => {
				if (!next || reorder.canOpenMenu()) setOpen(next);
			}}
			menu={open ? {
				items: Array.from({ length: total }, (_, position) => ({
					key: position,
					label: t('reorder.moveToPosition', { position: position + 1 }),
					disabled: index === position
				})),
				onClick: ({ key, domEvent }) => {
					if (handle.current) reorder.moveTo(handle.current, Number(key), name, domEvent.nativeEvent);
				}
			} : undefined}
		>
			<Button
				ref={handle}
				size="small"
				type="text"
				className="reorder-handle"
				icon={<Icon name="gripVertical" size={16} />}
				aria-label={t('reorder.handle', { name, position: index + 1, total })}
				aria-haspopup="menu"
				aria-expanded={open}
				{...reorder.handleProps(name, () => setOpen(true))}
			/>
		</Dropdown>
	);
}

export function ReorderFeedback({ reorder }: { reorder: Reorder }) {
	return (
		<>
			<span id={reorder.instructionsId} className="sr-only">{t('reorder.instructions')}</span>
			<span className="sr-only" role="status" aria-atomic="true">{reorder.announcement}</span>
		</>
	);
}
