/**
 * Platform AMap keys: the browser key and service host that the platform
 * Places page and the builds of sites on platform sources use. They live in
 * the platform library's site.yaml behind an If-Match save. The security
 * code is write-only: the form reports whether one is stored and sends it
 * only when the administrator typed a replacement.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Button, Input, Modal, Space } from 'antd';
import { RetryButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { PageLoading, StatusTag } from 'manager-ui/indicators';
import AMapFrame from '../../components/AMapFrame';
import Trans from '../../components/i18n/Trans';
import { ApiError, isTemporaryReadFailure } from '../../lib/api/client';
import { getPlatformAMap, putPlatformAMap, type PlatformAMap } from '../../lib/api/content';
import { apiErrorKey } from '../../lib/i18n/errors';
import { t, type MessageKey } from '../../lib/i18n/index';
import { sessionSnapshot, subscribeSession } from '../../lib/session';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';
import { useFeedback } from '../../lib/ui/feedback';

export default function AMapSettings() {
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const feedback = useFeedback();
	const [current, setCurrent] = useState<PlatformAMap | null>(null);
	const [browserKey, setBrowserKey] = useState('');
	const [serviceHost, setServiceHost] = useState('');
	const [securityInput, setSecurityInput] = useState('');
	const [etag, setEtag] = useState<string | null>(null);
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const [writeError, setWriteError] = useState<MessageKey | null>(null);
	const [conflict, setConflict] = useState(false);
	const [saving, setSaving] = useState(false);
	const [testOpen, setTestOpen] = useState(false);
	const epoch = useRef(0);
	const editable = session.user?.platformRole === 'admin';

	// Only platform administrators reach the endpoint at all.
	const load = useCallback(async () => {
		if (!editable) return;
		const my = ++epoch.current;
		setErrorKey(null);
		try {
			const { data, etag: header } = await getPlatformAMap();
			if (my !== epoch.current) return;
			setCurrent(data);
			setEtag(header);
			setBrowserKey(data.browserKey);
			setServiceHost(data.serviceHost);
			setSecurityInput('');
			setConflict(false);
			setWriteError(null);
		} catch (error) {
			if (my !== epoch.current) return;
			if (!isTemporaryReadFailure(error)) setCurrent(null);
			setErrorKey(apiErrorKey(error) ?? 'error.generic');
		}
	}, [editable]);

	useEffect(() => {
		void load();
		return () => {
			epoch.current++;
		};
	}, [load]);

	const dirty =
		current !== null &&
		(browserKey !== current.browserKey || serviceHost !== current.serviceHost || securityInput !== '');

	useUnsavedGuard(editable && (dirty || saving));

	async function save() {
		if (!current || etag === null || saving || conflict) return;
		const my = epoch.current;
		setSaving(true);
		setWriteError(null);
		try {
			const saved = await putPlatformAMap(
				{
					browserKey,
					serviceHost,
					// The code is write-only: send it only when the user typed one.
					...(securityInput !== '' ? { securityCode: securityInput } : {})
				},
				etag
			);
			if (my !== epoch.current) return;
			setCurrent(saved);
			setEtag(`"${saved.digest}"`);
			setBrowserKey(saved.browserKey);
			setServiceHost(saved.serviceHost);
			setSecurityInput('');
			feedback.success(t('settings.amap.saved'));
		} catch (error) {
			if (my !== epoch.current) return;
			if (error instanceof ApiError && error.code === 'precondition_failed') setConflict(true);
			else setWriteError(apiErrorKey(error) ?? 'error.generic');
		} finally {
			if (my === epoch.current) setSaving(false);
		}
	}

	if (!editable) return null;

	const missing = errorKey === 'error.notFound';
	return (
		<Panel flush={false}
			title={t('settings.amap.title')}
			actions={
				current ? (
					<Space>
						<Button disabled={dirty || saving || conflict || !current.browserKey} onClick={() => setTestOpen(true)}>
							{t('settings.testSaved')}
						</Button>
						<Button type="primary" loading={saving} disabled={!dirty || conflict} onClick={() => void save()}>
							<Trans text={t('common.save')} />
						</Button>
					</Space>
				) : null
			}
		>
			<Modal open={testOpen} destroyOnHidden title={t('settings.amap.test')} footer={null} onCancel={() => setTestOpen(false)}>
				{current && testOpen && <AMapFrame mapKey={current.browserKey} title={t('settings.amap.test')} className="" mode="album" points={[]} onMarker={() => undefined} />}
			</Modal>
			{errorKey && (
				<Alert
					type="error"
					showIcon
					title={t(missing ? 'settings.amap.missing' : errorKey)}
					description={current && t('common.staleData')}
					action={missing ? undefined : <RetryButton onClick={load} disabled={saving} />}
				/>
			)}
			{writeError && <Alert type="error" showIcon title={t(writeError)} />}
			{conflict && (
				<div className="control-group">
					<StatusTag kind="warning">{t('error.conflict')}</StatusTag>
					<Button disabled={saving} onClick={() => void load()}>
						{t('common.refresh')}
					</Button>
				</div>
			)}
			{!current && !errorKey && <PageLoading spec="section" />}
			{current && (
				<form
					className="form-grid"
					onSubmit={(event) => {
						event.preventDefault();
						void save();
					}}
				>
					<label className="field">
						<span className="field-label">{t('config.amapKey')}</span>
						<Input
							value={browserKey}
							maxLength={128}
							disabled={saving}
							onChange={(event) => setBrowserKey(event.target.value)}
						/>
					</label>
					<label className="field">
						<span className="field-label">{t('config.amapServiceHost')}</span>
						<Input
							value={serviceHost}
							maxLength={512}
							placeholder="https://…/_AMapService"
							disabled={saving}
							onChange={(event) => setServiceHost(event.target.value)}
						/>
					</label>
					<label className="field">
						<span className="field-label">
							{t('config.securityCode')} {current.amapSecurityCodeSet && <StatusTag kind="info">{t('config.securitySet')}</StatusTag>}
						</span>
						<Input.Password
							value={securityInput}
							maxLength={128}
							disabled={saving}
							placeholder={t('config.securityPlaceholder')}
							onChange={(event) => setSecurityInput(event.target.value)}
						/>
					</label>
					<p className="subtle section-caption">{t('settings.amap.caption')}</p>
				</form>
			)}
		</Panel>
	);
}
