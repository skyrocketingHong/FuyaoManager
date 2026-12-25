import { PageLoading as LibraryPageLoading } from 'fuyao-web-ui/indicators';
import { t } from '../lib/i18n/index';

export default function PageLoading({
	spec = 'page',
	label
}: {
	spec?: 'page' | 'section' | 'fill';
	label?: string;
}) {
	return (
		<LibraryPageLoading
			spec={spec}
			label={label ?? t('common.loading')}
			className={`page-loading page-loading--${spec}`}
		/>
	);
}
