import { useState } from 'react';
import { Alert, Button, Space } from 'antd';
import { api } from '../../../../lib/api/client';
import type { components } from '../../../../lib/api/schema';
import { apiErrorKey } from '../../../../lib/i18n/errors';
import { t, type MessageKey } from '../../../../lib/i18n/index';

type EntranceProbe = components['schemas']['CaddyEntranceProbe'];

export default function EntranceVerification({ siteId, originUrl }: { siteId: string; originUrl: string }) {
	const [probing, setProbing] = useState(false);
	const [result, setResult] = useState<EntranceProbe>();
	const [error, setError] = useState<MessageKey>();

	async function verify() {
		if (probing) return;
		setProbing(true);
		setError(undefined);
		setResult(undefined);
		try {
			const response = await api<EntranceProbe>('POST', `/api/v1/sites/${encodeURIComponent(siteId)}/caddy/probe`);
			setResult(response.data);
		} catch (err) {
			setError(apiErrorKey(err) ?? 'error.generic');
		} finally {
			setProbing(false);
		}
	}

	return (
		<>
			<div className="control-group">
				<a href={originUrl} target="_blank" rel="noreferrer">{originUrl}</a>
				<Button loading={probing} onClick={() => void verify()}>{t('caddy.probe')}</Button>
			</div>
			{error && <Alert showIcon type="error" title={t(error)} />}
			{result && (
				<Alert
					showIcon
					type={result.status === 'verified' ? 'success' : 'warning'}
					title={t(`caddy.probe.${result.status}`)}
					description={
						<Space orientation="vertical" size={2}>
							{result.httpStatus && <span>HTTP {result.httpStatus}</span>}
							{result.dnsStatus !== 'ip' && <span>{t(`caddy.probe.dns.${result.dnsStatus}`, { addresses: result.addresses.join(', ') })}</span>}
						</Space>
					}
				/>
			)}
		</>
	);
}
