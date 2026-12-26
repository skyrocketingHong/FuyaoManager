import { useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { t } from '../lib/i18n';
import { sessionSnapshot, subscribeSession } from '../lib/session';

export default function IntegrationLink({ service }: { service: 'ai' | 'map' }) {
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	return session.status === 'authenticated' && session.user?.platformRole === 'admin'
		? <ServiceDestination service={service} /> : null;
}

function ServiceDestination({ service }: { service: 'ai' | 'map' }) {
	const location = useLocation();
	if (location.pathname === '/integrations') return null;
	return <Link to={'/integrations?tab=' + service}>
		{t(service === 'ai' ? 'settings.ai.title' : 'settings.amap.title')}
	</Link>;
}
