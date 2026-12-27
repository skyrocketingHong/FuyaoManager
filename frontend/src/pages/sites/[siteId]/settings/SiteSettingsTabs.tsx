import { useNavigate, useParams } from 'react-router-dom';
import { PageTabs } from 'manager-ui/forms';
import { t } from '../../../../lib/i18n';
import { usePageQuery } from '../../../../lib/navigation/query';

// Basic settings and the site document have distinct revisions and draft lifetimes.
export default function SiteSettingsTabs({ value, disabled, owner }: {
	value: 'basic' | 'general' | 'services' | 'links' | 'payments';
	owner: boolean;
	disabled: boolean;
}) {
	const { siteId = '' } = useParams();
	const navigate = useNavigate();
	const [, setParams] = usePageQuery();
	const base = '/sites/' + encodeURIComponent(siteId);
	return <PageTabs
		value={value}
		ariaLabel={t('nav.settings')}
		disabled={disabled}
		options={[
			{ value: 'basic', label: t('settings.basicTab') },
			{ value: 'general', label: t('nav.config') },
			{ value: 'services', label: t('config.servicesTab') },
			{ value: 'links', label: t('config.linksTab') },
			...(owner ? [{ value: 'payments', label: t('pay.tab') }] : [])
		]}
		onChange={(next) => {
			if (next === 'basic') return navigate(base + '/settings');
			const tab = next === 'general' ? null : next;
			if (value === 'basic') return navigate(base + '/config' + (tab ? '?tab=' + tab : ''));
			return setParams({ tab });
		}}
	/>;
}
