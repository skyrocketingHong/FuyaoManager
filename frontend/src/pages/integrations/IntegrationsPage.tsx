import { PageTabs, usePageHeader } from 'manager-ui/forms';
import { t } from '../../lib/i18n';
import { queryChoice, usePageQuery } from '../../lib/navigation/query';
import AMapSettings from './AMapSettings';
import ModelSettings from './ModelSettings';

export default function IntegrationsPage() {
	const [params, setParams] = usePageQuery();
	const tab = queryChoice(params, 'tab', ['map', 'ai'], 'map');
	const tabs = <PageTabs value={tab} ariaLabel={t('nav.integrations')}
		options={[
			{ value: 'map', label: t('settings.amap.title') },
			{ value: 'ai', label: t('settings.ai.title') }
		]}
		onChange={(value) => setParams({ tab: value === 'map' ? null : value })} />;
	const inHeader = usePageHeader({ leading: tabs });
	return (
		<div className="page-stack">
			{!inHeader && tabs}
			{tab === 'ai' ? <ModelSettings /> : <AMapSettings />}
		</div>
	);
}
