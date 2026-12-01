import { Button, Space } from 'antd';
import { t } from '../../../lib/i18n/index';

export default function PostSearchEmpty({ onClear }: { onClear: () => void }) {
	return (
		<Space orientation="vertical">
			<span>{t('common.noSearchResults')}</span>
			<Button onClick={onClear}>{t('common.clearFilters')}</Button>
		</Space>
	);
}
