import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ErrorBoundary, ErrorFallbackView } from 'manager-ui/indicators';
import { t } from '../lib/i18n/index';

export default function PageBoundary({ children }: { children: ReactNode }) {
	const location = useLocation();
	return (
		<ErrorBoundary
			resetKey={location.key}
			renderFallback={(retry) => (
				<ErrorFallbackView
					title={t('app.pageError')}
					retryLabel={t('common.retry')}
					onRetry={retry}
					homeLink={<Link to="/sites">{t('nav.platformHome')}</Link>}
				/>
			)}
		>
			{children}
		</ErrorBoundary>
	);
}
