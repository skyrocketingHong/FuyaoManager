import { useEffect, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { RouteErrorView } from 'manager-ui/indicators';
import { i18nSnapshot, subscribeI18n, t } from '../lib/i18n/index';
import { documentTitle } from '../lib/title/index';

export default function RouteErrorPage() {
	const { locale } = useSyncExternalStore(subscribeI18n, i18nSnapshot);
	useEffect(() => {
		document.title = documentTitle(t('app.pageError'));
	}, [locale]);

	return (
		<RouteErrorView
			title={t('app.pageError')}
			reloadLabel={t('app.reloadPage')}
			homeLink={<Link to="/sites">{t('nav.platformHome')}</Link>}
		/>
	);
}
