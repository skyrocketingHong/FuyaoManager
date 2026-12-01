import { useCallback, useEffect, useId, useState, useSyncExternalStore } from 'react';
import { Alert, Button, Form, Input, Select } from 'antd';
import { useParams } from 'react-router-dom';
import { RetryButton } from '../../../../components/ActionButton';
import { usePageHeader } from '../../../../components/PageHeader';
import { Panel } from '../../../../components/Panel';
import { useAdminMutation, useAdminQuery } from '../../../../lib/admin/requests';
import { ApiError, currentAuthGeneration } from '../../../../lib/api/client';
import { getPublicPageSettings, putPublicPageSettings, type PublicPageSettings as Settings } from '../../../../lib/api/public-page';
import { EditableDoc } from '../../../../lib/editing/EditableDoc';
import { useUnsavedGuard } from '../../../../lib/editing/useUnsavedGuard';
import { t } from '../../../../lib/i18n/index';
import { useFeedback } from '../../../../lib/ui/feedback';

export default function PublicPageSettings() {
	const { siteId = '' } = useParams();
	return <PublicPageEditor key={`${currentAuthGeneration()}:${siteId}`} siteId={siteId} />;
}

function PublicPageEditor({ siteId }: { siteId: string }) {
	const [editor] = useState(() => new EditableDoc<Settings>());
	const { baseline, draft, etag, conflict, saving } = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
	const load = useCallback((signal: AbortSignal) => getPublicPageSettings(siteId, signal), [siteId]);
	const query = useAdminQuery(load);
	const mutation = useAdminMutation();
	const feedback = useFeedback();
	const formId = useId();
	const titleField = `${formId}-title`;
	const noticeField = `${formId}-notice`;
	const [invalid, setInvalid] = useState<'title' | 'notice' | null>(null);
	const values = query.error ? null : draft ?? baseline;
	const dirty = editor.isDirty();
	const disabled = mutation.busy || query.loading || conflict;

	useEffect(() => {
		if (query.data) editor.load(query.data.data, query.data.etag);
	}, [query.data, editor]);
	useUnsavedGuard(dirty || mutation.busy);

	function edit(patch: Partial<Settings>) {
		editor.mutate((current) => ({ ...current, ...patch }));
		if (invalid && (invalid in patch || 'noticePreset' in patch)) setInvalid(null);
	}

	async function save() {
		if (!draft || !dirty || disabled || query.error) return;
		const title = draft.title.trim();
		const notice = draft.noticePreset === 'custom' ? draft.notice.trim() : '';
		if (!title || [...title].length > 80) {
			setInvalid('title');
			document.getElementById(titleField)?.focus();
			return;
		}
		if (draft.noticePreset === 'custom' && (!notice || [...notice].length > 500)) {
			setInvalid('notice');
			document.getElementById(noticeField)?.focus();
			return;
		}
		await mutation.run(
			async () => {
				const submitted = editor.beginSave() ?? draft;
				try {
					return await putPublicPageSettings(siteId, { ...submitted, title, notice }, etag);
				} catch (error) {
					editor.rejectSave(error instanceof ApiError && error.status === 412);
					throw error;
				}
			},
			({ data, etag: savedETag }) => {
				editor.resolveSave(data, savedETag);
				feedback.success(t('settings.publicPage.saved'));
			}
		);
	}

	async function syncConflict() {
		if (!baseline || !draft) return;
		await mutation.run(() => getPublicPageSettings(siteId), ({ data, etag: refreshedETag }) => {
			const noticeChanged = draft.noticePreset !== baseline.noticePreset || draft.notice !== baseline.notice;
			const merged = {
				...data,
				title: draft.title === baseline.title ? data.title : draft.title,
				noticePreset: noticeChanged ? draft.noticePreset : data.noticePreset,
				notice: noticeChanged ? draft.notice : data.notice,
				template: draft.template === baseline.template ? data.template : draft.template,
				colorScheme: draft.colorScheme === baseline.colorScheme ? data.colorScheme : draft.colorScheme,
				background: draft.background === baseline.background ? data.background : draft.background
			};
			editor.syncAfterConflict(data, refreshedETag);
			editor.setDraft(merged);
		});
	}

	const publishLabel = t('settings.publicPage.publish');
	const action = values && (
		<Button
			type="primary"
			htmlType="submit"
			form={formId}
			aria-label={publishLabel}
			disabled={!dirty || disabled}
			loading={saving}
		>
			{publishLabel}
		</Button>
	);
	const header = usePageHeader({ actions: action }, !!values);
	return (
		<Panel
			title={t('settings.publicPage.title')}
			loading={!values && !query.error}
			actions={header ? undefined : action}
		>
			{query.error && (
				<Alert
					type={query.error === 'settings.publicPage.unavailable' ? 'warning' : 'error'}
					title={t(query.error)}
					showIcon
					action={<RetryButton loading={query.loading} onClick={query.reload} />}
				/>
			)}
			{mutation.error && mutation.error !== 'error.conflict' && (
				<Alert type="error" title={t(mutation.error)} showIcon />
			)}
			{conflict && (
				<Alert
					type="warning"
					title={t('error.conflict')}
					showIcon
					action={(
						<Button disabled={mutation.busy} onClick={() => void syncConflict()}>
							{t('posts.conflictAction')}
						</Button>
					)}
				/>
			)}
			{values && (
				<Form
					id={formId}
					aria-label={t('settings.publicPage.title')}
					layout="vertical"
					colon={false}
					noValidate
					disabled={disabled}
					onFinish={() => void save()}
				>
					<div className="form-grid">
						<Form.Item
							label={t('settings.publicPage.pageTitle')}
							htmlFor={titleField}
							required
							validateStatus={invalid === 'title' ? 'error' : undefined}
							help={invalid === 'title' && (
								<span id={`${titleField}-error`} role="alert">{t('settings.publicPage.invalidTitle')}</span>
							)}
						>
							<Input
								id={titleField}
								name="title"
								required
								value={values.title}
								aria-invalid={invalid === 'title'}
								aria-describedby={invalid === 'title' ? `${titleField}-error` : undefined}
								onChange={(event) => edit({ title: event.target.value })}
							/>
						</Form.Item>
						<Form.Item label={t('settings.publicPage.noticePreset')} htmlFor={`${formId}-preset`}>
							<Select<Settings['noticePreset']>
								id={`${formId}-preset`}
								value={values.noticePreset}
								options={[
									{ value: 'internal-network', label: t('settings.publicPage.internalNetwork') },
									{ value: 'restricted', label: t('settings.publicPage.restricted') },
									{ value: 'custom', label: t('settings.publicPage.custom') }
								]}
								onChange={(noticePreset) => edit({ noticePreset })}
							/>
						</Form.Item>
					</div>
					{values.noticePreset === 'custom' && (
						<Form.Item
							label={t('settings.publicPage.notice')}
							htmlFor={noticeField}
							required
							validateStatus={invalid === 'notice' ? 'error' : undefined}
							help={invalid === 'notice' && (
								<span id={`${noticeField}-error`} role="alert">{t('settings.publicPage.invalidNotice')}</span>
							)}
						>
							<Input.TextArea
								id={noticeField}
								name="notice"
								required
								rows={3}
								classNames={{ textarea: 'auto-grow-field' }}
								value={values.notice}
								aria-invalid={invalid === 'notice'}
								aria-describedby={invalid === 'notice' ? `${noticeField}-error` : undefined}
								onChange={(event) => edit({ notice: event.target.value })}
							/>
						</Form.Item>
					)}
					<div className="form-grid">
						<Form.Item label={t('settings.publicPage.template')} htmlFor={`${formId}-template`}>
							<Select<Settings['template']>
								id={`${formId}-template`}
								value={values.template}
								options={[
									{ value: 'centered', label: t('settings.publicPage.centered') },
									{ value: 'compact', label: t('settings.publicPage.compact') }
								]}
								onChange={(template) => edit({ template })}
							/>
						</Form.Item>
						<Form.Item label={t('settings.publicPage.background')} htmlFor={`${formId}-background`}>
							<Select<Settings['background']>
								id={`${formId}-background`}
								value={values.background}
								options={[
									{ value: 'aurora', label: t('settings.publicPage.aurora') },
									{ value: 'plain', label: t('settings.publicPage.plain') }
								]}
								onChange={(background) => edit({ background })}
							/>
						</Form.Item>
						<Form.Item label={t('appearance.mode')} htmlFor={`${formId}-color`}>
							<Select<Settings['colorScheme']>
								id={`${formId}-color`}
								value={values.colorScheme}
								options={[
									{ value: 'system', label: t('appearance.system') },
									{ value: 'light', label: t('appearance.light') },
									{ value: 'dark', label: t('appearance.dark') }
								]}
								onChange={(colorScheme) => edit({ colorScheme })}
							/>
						</Form.Item>
					</div>
				</Form>
			)}
		</Panel>
	);
}
