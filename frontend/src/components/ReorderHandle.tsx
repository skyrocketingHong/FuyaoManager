import { ReorderHandle as LibraryReorderHandle, ReorderFeedback as LibraryReorderFeedback } from 'fuyao-web-ui/buttons';
import type { useReorder } from '../lib/ui/useReorder';
import Icon from './icons/Icon';
import { t } from '../lib/i18n/index';

type Reorder = ReturnType<typeof useReorder>;

export function ReorderHandle({ reorder, name, index, total }: {
	reorder: Reorder;
	name: string;
	index: number;
	total: number;
}) {
	return (
		<LibraryReorderHandle
			reorder={reorder}
			name={name}
			index={index}
			total={total}
			icon={<Icon name="gripVertical" size={16} />}
			labels={{
				moveToPosition: (position) => t('reorder.moveToPosition', { position }),
				handle: ({ position, total: count }) => t('reorder.handle', { name, position, total: count })
			}}
		/>
	);
}

export function ReorderFeedback({ reorder }: { reorder: Reorder }) {
	return <LibraryReorderFeedback reorder={reorder} instructions={t('reorder.instructions')} />;
}
