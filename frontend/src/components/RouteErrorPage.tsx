import { useEffect, useSyncExternalStore } from 'react';
import { Button, Card, Result } from 'antd';
import { Link } from 'react-router-dom';
import { i18nSnapshot, subscribeI18n, t } from '../lib/i18n/index';
import { documentTitle } from '../lib/title/index';

export default function RouteErrorPage() {
	const { locale } = useSyncExternalStore(subscribeI18n, i18nSnapshot);
	useEffect(() => {
		document.title = documentTitle(t('app.pageError'));
	}, [locale]);

	return (
		<main className="auth-screen" role="alert">
			<Card className="auth-card">
				<Result
					status="error"
					title={t('app.pageError')}
					extra={
						<div className="control-group">
							<Button type="primary" onClick={() => window.location.reload()}>
								{t('app.reloadPage')}
							</Button>
							<Link to="/sites">{t('nav.platformHome')}</Link>
						</div>
					}
				/>
			</Card>
		</main>
	);
}
