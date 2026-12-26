/**
 * Model access: the chat model the console calls for the AI actions (photo
 * captions, article drafts). Nothing is preset; the administrator names
 * the API format, the base URL and the model, and the API key stays on
 * the backend, write-only. The configuration lives in the platform
 * library's site.yaml behind an If-Match save.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Button, Input, Select, Space } from 'antd';
import { RetryButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { PageLoading, StatusTag } from 'manager-ui/indicators';
import Trans from '../../components/i18n/Trans';
import { ApiError, isTemporaryReadFailure } from '../../lib/api/client';
import { getPlatformAI, putPlatformAI, testPlatformAI, type PlatformAI } from '../../lib/api/content';
import { apiErrorKey } from '../../lib/i18n/errors';
import { t, type MessageKey } from '../../lib/i18n/index';
import { sessionSnapshot, subscribeSession } from '../../lib/session';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';
import { useFeedback } from '../../lib/ui/feedback';

const formats = ['openai', 'anthropic'] as const;
type Format = (typeof formats)[number] | '';

export default function ModelSettings() {
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const feedback = useFeedback();
	const [current, setCurrent] = useState<PlatformAI | null>(null);
	const [format, setFormat] = useState<Format>('');
	const [baseUrl, setBaseUrl] = useState('');
	const [model, setModel] = useState('');
	const [keyInput, setKeyInput] = useState('');
	const [etag, setEtag] = useState<string | null>(null);
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const [writeError, setWriteError] = useState<MessageKey | null>(null);
	const [conflict, setConflict] = useState(false);
	const [saving, setSaving] = useState(false);
	const [testing, setTesting] = useState(false);
	const epoch = useRef(0);
	const editable = session.user?.platformRole === 'admin';

	const load = useCallback(async () => {
		if (!editable) return;
		const my = ++epoch.current;
		setErrorKey(null);
		try {
			const { data, etag: header } = await getPlatformAI();
			if (my !== epoch.current) return;
			setCurrent(data);
			setEtag(header);
			setFormat((formats.includes(data.format as (typeof formats)[number]) ? data.format : '') as Format);
			setBaseUrl(data.baseUrl);
			setModel(data.model);
			setKeyInput('');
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
		(format !== (current.format || '') || baseUrl !== current.baseUrl || model !== current.model || keyInput !== '');

	useUnsavedGuard(editable && (dirty || saving));

	async function save() {
		if (!current || etag === null || saving || conflict) return;
		const my = epoch.current;
		setSaving(true);
		setWriteError(null);
		try {
			const saved = await putPlatformAI(
				{
					format,
					baseUrl: baseUrl.trim(),
					model: model.trim(),
					// The key is write-only: send it only when the user typed one.
					...(keyInput !== '' ? { apiKey: keyInput } : {})
				},
				etag
			);
			if (my !== epoch.current) return;
			setCurrent(saved);
			setEtag(`"${saved.digest}"`);
			setFormat((formats.includes(saved.format as (typeof formats)[number]) ? saved.format : '') as Format);
			setBaseUrl(saved.baseUrl);
			setModel(saved.model);
			setKeyInput('');
			feedback.success(t('settings.ai.saved'));
		} catch (error) {
			if (my !== epoch.current) return;
			if (error instanceof ApiError && error.code === 'precondition_failed') setConflict(true);
			else setWriteError(apiErrorKey(error) ?? 'error.generic');
		} finally {
			if (my === epoch.current) setSaving(false);
		}
	}

	async function test() {
		if (!etag || !current?.model || !current.baseUrl || dirty || testing || saving || conflict) return;
		const my = epoch.current;
		setTesting(true);
		setWriteError(null);
		try {
			await testPlatformAI(etag);
			if (my === epoch.current) feedback.success(t('settings.ai.testPassed'));
		} catch (error) {
			if (my !== epoch.current) return;
			if (error instanceof ApiError && error.code === 'precondition_failed') setConflict(true);
			else setWriteError(apiErrorKey(error) ?? 'error.generic');
		} finally {
			setTesting(false);
		}
	}

	if (!editable) return null;

	const missing = errorKey === 'error.notFound';
	return (
		<Panel flush={false}
			title={t('settings.ai.title')}
			actions={
				current ? (
					<Space>
						<Button loading={testing} disabled={dirty || saving || conflict || !current.model || !current.baseUrl} onClick={() => void test()}>
							{t('settings.testSaved')}
						</Button>
						<Button type="primary" loading={saving} disabled={!dirty || conflict || testing} onClick={() => void save()}>
							<Trans text={t('common.save')} />
						</Button>
					</Space>
				) : null
			}
		>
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
						<span className="field-label">{t('settings.ai.format')}</span>
						<Select<Format>
							aria-label={t('settings.ai.format')}
							value={format}
							disabled={saving}
							options={[
								{ value: '', label: t('settings.ai.formatNone') },
								...formats.map((value) => ({ value, label: t(`settings.ai.format.${value}`) }))
							]}
							onChange={setFormat}
						/>
					</label>
					<label className="field">
						<span className="field-label">{t('settings.ai.baseUrl')}</span>
						<Input
							value={baseUrl}
							maxLength={512}
							placeholder="https://api.example.com/v1"
							disabled={saving}
							onChange={(event) => setBaseUrl(event.target.value)}
						/>
					</label>
					<label className="field">
						<span className="field-label">{t('settings.ai.model')}</span>
						<Input
							value={model}
							maxLength={200}
							disabled={saving}
							onChange={(event) => setModel(event.target.value)}
						/>
					</label>
					<label className="field">
						<span className="field-label">
							{t('settings.ai.apiKey')} {current.apiKeySet && <StatusTag kind="info">{t('config.securitySet')}</StatusTag>}
						</span>
						<Input.Password
							value={keyInput}
							maxLength={512}
							disabled={saving}
							placeholder={t('config.securityPlaceholder')}
							onChange={(event) => setKeyInput(event.target.value)}
						/>
					</label>
					<p className="subtle section-caption">{t('settings.ai.caption')}</p>
				</form>
			)}
		</Panel>
	);
}
