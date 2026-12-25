import { useReorder as useLibraryReorder } from 'fuyao-web-ui/buttons';
import { t } from '../i18n/index';

export function useReorder(enabled: boolean, onMove: (from: number, to: number, group?: string) => void) {
	return useLibraryReorder(enabled, onMove, {
		cancelled: (name) => t('reorder.cancelled', { name }),
		dropped: (name, position, total) => t('reorder.dropped', { name, position, total }),
		picked: (name, position, total) => t('reorder.picked', { name, position, total }),
		moved: (name, position, total) => t('reorder.moved', { name, position, total })
	});
}
