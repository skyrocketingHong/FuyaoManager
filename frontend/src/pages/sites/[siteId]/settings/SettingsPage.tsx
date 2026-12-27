import { useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSyncExternalStore } from 'react';
import { Alert, Button, Form, Input, Select } from 'antd';
import { ActionButton, RetryButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { usePageHeader } from 'manager-ui/forms';
import { PageLoading } from 'manager-ui/indicators';
import Trans from '../../../../components/i18n/Trans';
import { SettingsEditor } from '../../../../lib/sites/settings-editor';
import { useUnsavedGuard } from '../../../../lib/editing/useUnsavedGuard';
import { t } from '../../../../lib/i18n/index';
import SiteSettingsTabs from './SiteSettingsTabs';
import { currentAuthGeneration } from '../../../../lib/api/client';
import { upsertSite } from '../../../../lib/sites/site-list';
import { useRefreshCurrentSite } from '../../../../components/layout/SiteBoundary';
import { useFeedback } from '../../../../lib/ui/feedback';

export default function SettingsPage() {
	const { siteId } = useParams<{ siteId: string }>();
	const navigate = useNavigate();
	const feedback = useFeedback();
	const generation = currentAuthGeneration();
	const refreshSite = useRefreshCurrentSite();
	// A fresh editor per siteId keeps baseline, ETag, and edits from leaking
	// across sites.
	const editor = useMemo(
		() =>
			new SettingsEditor({
				onUnauthenticated: async () => {
					navigate('/login');
				}
			}),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[siteId]
	);

	useEffect(() => {
		void editor.load(siteId ?? '');
	}, [editor, siteId]);

	const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
	const phase = state.phase;
	const dirty = editor.dirtyFields();
	const editable = editor.editable();
	const saving = phase.kind === 'saving';
	useUnsavedGuard(editable && (dirty.length > 0 || saving));
	useEffect(() => {
		if (phase.kind === 'saved' && state.site) {
			upsertSite(state.site, generation);
			refreshSite?.();
			feedback.open({ id: 'site-settings', type: 'success', content: t('settings.savedAt', { revision: phase.revision }) });
		}
	}, [feedback, phase, generation, refreshSite, state.site]);
	const saveAction = state.site && (
		<ActionButton
			type="primary"
			loading={saving}
			disabledReason={!editable ? t('error.forbidden') : dirty.length === 0 ? t('common.noChanges') : undefined}
			onClick={() => void editor.save()}
		>
			<Trans text={t('common.save')} />
		</ActionButton>
	);
	const tabs = <SiteSettingsTabs owner={state.site?.role === 'owner'} value="basic" disabled={saving} />;
	const inHeader = usePageHeader({ leading: tabs, actions: saveAction });

	return (
		<div className="page-stack">
			{!inHeader && <div className="table-panel-header">{tabs}{saveAction}</div>}
			<Panel flush={false}>
				{phase.kind === 'loading' ? (
					<PageLoading spec="section" label={t('common.loading')} />
				) : state.site === null ? (
					// Load failed before the site was known: nothing to edit yet.
					phase.kind === 'error' ? (
						<Alert
							type="error"
							showIcon
							title={t(phase.key as never)}
							action={<RetryButton onClick={() => void editor.load(siteId ?? '')} />}
						/>
					) : null
				) : (
					<>
						{phase.kind === 'saved' && dirty.length > 0 ? (
							<Alert
								type="info"
								showIcon
								title={t('settings.savedWithEdits', { revision: phase.revision })}
								style={{ marginBottom: 16 }}
							/>
						) : null}
						{phase.kind === 'error' ? (
							// The form stays below, editable, so the user can adjust and retry.
							<Alert
								type="error"
								showIcon
								title={t(phase.key as never)}
								style={{ marginBottom: 16 }}
							/>
						) : null}
						{phase.kind === 'conflict' ? (
							<Alert
								type="warning"
								showIcon
								title={<Trans text={t('settings.conflictTitle')} />}
								description={
									<>
										{t('settings.conflictBody')}
										{phase.synced ? (
											<div style={{ marginTop: 8 }}>{t('settings.conflictSynced')}</div>
										) : (
											<div style={{ marginTop: 8 }}>
												<Button onClick={() => void editor.syncAfterConflict()}>
													<Trans text={t('settings.conflictAction')} />
												</Button>
											</div>
										)}
									</>
								}
								style={{ marginBottom: 16 }}
							/>
						) : null}
						{!editable ? (
							<Alert
								type="info"
								showIcon
								title={t('settings.viewerNotice')}
								style={{ marginBottom: 16 }}
							/>
						) : null}
						<Form layout="vertical" className="form-narrow" aria-label={t('settings.title')}>
							<Form.Item label={t('settings.name')} htmlFor="settings-name">
								<Input
									id="settings-name"
									value={state.name}
									onChange={(e) => editor.setField('name', e.target.value)}
									disabled={!editable}
								/>
							</Form.Item>
							<Form.Item label={t('settings.description')} htmlFor="settings-description">
								<Input.TextArea
									id="settings-description"
									value={state.description}
									onChange={(e) => editor.setField('description', e.target.value)}
									disabled={!editable}
									rows={3}
									classNames={{ textarea: 'auto-grow-field' }}
								/>
							</Form.Item>
							<Form.Item label={t('settings.defaultLocale')} htmlFor="settings-locale">
								<Select
									id="settings-locale"
									value={state.defaultLocale}
									onChange={(value) => editor.setField('defaultLocale', value)}
									disabled={!editable}
									options={[
										{ value: 'zh-CN', label: t('settings.locale.zh-CN') },
										{ value: 'en-US', label: t('settings.locale.en-US') }
									]}
								/>
							</Form.Item>
						</Form>
					</>
				)}
			</Panel>
		</div>
	);
}
