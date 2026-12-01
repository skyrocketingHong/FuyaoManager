import DeployThemeButton from '../delivery/DeployThemeButton';
import { useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSyncExternalStore } from 'react';
import {
	Alert,
	Button,
	Form,
	Input,
	InputNumber,
	Radio,
	Select,
	Space,
	Switch,
	Typography
} from 'antd';
import Trans from '../../../../components/i18n/Trans';
import { RetryButton } from '../../../../components/ActionButton';
import PageLoading from '../../../../components/PageLoading';
import StatusTag from '../../../../components/StatusTag';
import { Panel } from '../../../../components/Panel';
import { PageTabs, usePageHeader } from '../../../../components/PageHeader';
import { useAdminMutation } from '../../../../lib/admin/requests';
import { createBuild } from '../../../../lib/api/management';
import { loadSiteList } from '../../../../lib/sites/site-list';
import { ThemeSelection } from '../../../../lib/themes/theme-selection';
import { useUnsavedGuard } from '../../../../lib/editing/useUnsavedGuard';
import { configTextFromFields, fieldsFromSchema } from '../../../../lib/themes/schemaForm';
import { usePageQuery } from '../../../../lib/navigation/query';
import { t } from '../../../../lib/i18n/index';

export default function ThemePage({
	view = 'all'
}: {
	view?: 'all' | 'selection' | 'configuration';
}) {
	const { siteId } = useParams<{ siteId: string }>();
	const navigate = useNavigate();
	const [query, setQuery] = usePageQuery();
	const candidateId = query.get('candidate');
	const candidateVersion = query.get('version');
	const candidate = useMemo(() => candidateId === null && candidateVersion === null ? undefined : {
		id: candidateId ?? '', version: candidateVersion ?? ''
	}, [candidateId, candidateVersion]);
	const store = useMemo(
		() =>
			new ThemeSelection({
				onUnauthenticated: async () => {
					navigate('/login');
				}
			}),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[siteId]
	);

	useEffect(() => {
		void store.load(siteId ?? '', candidate);
	}, [store, siteId, candidate]);

	const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
	const phase = state.phase;
	const editable = store.editable();
	const preview = useAdminMutation();
	useUnsavedGuard(editable && store.dirty());

	// Visual fields for the selected theme's declared config schema. The
	// JSON view and the form edit the same store state (configText).
	const selectedTheme = state.themes.find((th) => `${th.themeId}@${th.version}` === state.selected);
	const schemaFields = fieldsFromSchema(selectedTheme?.configSchema);
	const configValues = (() => {
		try {
			return JSON.parse(state.configText || '{}') as Record<string, unknown>;
		} catch {
			return {};
		}
	})();
	function setFieldValue(key: string, value: unknown) {
		const next = configTextFromFields(state.configText, schemaFields, {
			...configValues,
			[key]: value
		});
		if (next !== null) store.setConfig(next);
	}
	const actions = (
		<div className="control-group">
		<Button
			type="primary"
			loading={phase.kind === 'saving'}
			disabled={!editable || state.selected === null || !store.dirty() || preview.busy}
			onClick={() =>
				void store.save().then(() => {
					if (store.getSnapshot().phase.kind === 'saved') {
						void loadSiteList(true);
						if (candidate && !store.dirty()) setQuery({ candidate: null, version: null }, true);
					}
				})
			}
		>
			{t(view === 'configuration' ? 'themes.saveConfig' : 'themes.save')}
		</Button>
		{siteId && editable && selectedTheme && (
			<Button
				loading={preview.busy}
				disabled={phase.kind === 'saving' || (phase.kind === 'conflict' && !phase.synced) || preview.error === 'error.conflict'}
				onClick={() => void preview.run(async () => {
					if (store.dirty()) await store.save();
					const saved = store.getSnapshot();
					if (store.dirty() || saved.savedSelected !== state.selected || !saved.revision) return null;
					const build = await createBuild(siteId, undefined, saved.revision);
					await loadSiteList(true);
					return build;
				}, (build) => {
					if (build) navigate(`/sites/${siteId}/builds?buildId=${encodeURIComponent(build.id)}`);
				})}
			>
				{t(store.dirty() ? 'delivery.saveAndPreview' : 'delivery.buildPreview')}
			</Button>
		)}
		{siteId && state.site?.workspace?.deployable && selectedTheme && editable && <DeployThemeButton key={siteId} siteId={siteId} draft={{
			label: `${selectedTheme.themeId} @ ${selectedTheme.version}`,
			save: async () => {
				if (store.dirty()) await store.save();
				const saved = store.getSnapshot();
				if (store.dirty() || !saved.revision || saved.savedSelected !== state.selected) return null;
				return { themeId: selectedTheme.themeId, themeVersion: selectedTheme.version, themeSelectionRevision: saved.revision };
			}
		}} />}
		</div>
	);
	const content =
		view === 'all' ? undefined : (
			<PageTabs
				value={view}
				options={[
					{ value: 'selection', label: t('nav.themeSelection') },
					{
						value: 'configuration',
						label: t('nav.themeConfiguration'),
						disabled: !state.hasSelection
					}
				]}
				onChange={(value) => setQuery({ tab: value === 'selection' ? null : value })}
				ariaLabel={t('nav.theme')}
			/>
		);
	const header = usePageHeader({ content, actions });

	return (
		<div className="page-stack">
			{preview.error && <Alert
				type="error"
				showIcon
				title={t(preview.error)}
				action={preview.error === 'error.conflict' && siteId ? (
					<Button onClick={() => void store.syncAfterConflict(siteId).then(preview.clearError)}>{t('settings.conflictAction')}</Button>
				) : undefined}
			/>}
			<Panel
				title={
					<Trans
						text={t(
							view === 'selection'
								? 'nav.themeSelection'
								: view === 'configuration'
									? 'nav.themeConfiguration'
									: 'themes.title'
						)}
					/>
				}
			>
				{phase.kind === 'loading' ? (
					<PageLoading spec="section" label={t('common.loading')} />
				) : state.site === null && phase.kind === 'error' ? (
					<Alert type="error" showIcon title={t(phase.key as never)}
						action={<RetryButton onClick={() => void store.load(siteId ?? '', candidate)} />} />
				) : (
					<>
						{candidate && (!editable || !state.site?.workspace?.themeSelectable ||
							!state.themes.some((theme) => theme.id === candidate.id && theme.version === candidate.version)) &&
							<Alert type="warning" showIcon title={t('themes.unavailableCandidate')} />}
						{phase.kind === 'saved' ? (
							<Alert
								type="success"
								showIcon
								title={<Trans text={t('common.saved')} />}
								style={{ marginBottom: 16 }}
							/>
						) : null}
						{phase.kind === 'error' ? (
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
									phase.synced ? (
										t('settings.conflictSynced')
									) : (
										<Button onClick={() => void store.syncAfterConflict(siteId ?? '')}>
											{t('settings.conflictAction')}
										</Button>
									)
								}
								style={{ marginBottom: 16 }}
							/>
						) : null}
						<Form labelCol={{ span: 4 }}>
							<Form.Item label={t('themes.current')} htmlFor="theme-saved">
								<span id="theme-saved" className="control-group">
									{state.hasSelection && state.savedSelected ? (
										<StatusTag kind="success">{state.savedSelected.replace('@', ' @ ')}</StatusTag>
									) : (
										<StatusTag kind="neutral">{t('themes.unselected')}</StatusTag>
									)}
								</span>
							</Form.Item>
							{view !== 'configuration' && (
								<Form.Item label={t('themes.select')} htmlFor="theme-select">
									<Radio.Group
										id="theme-select"
										value={state.selected}
										onChange={(e) => store.select(e.target.value as string)}
										disabled={!editable}
									>
										<Space orientation="vertical">
											{state.themes.map((theme) => (
												<Radio
													key={`${theme.themeId}@${theme.version}`}
													value={`${theme.themeId}@${theme.version}`}
												>
													{theme.name ?? theme.themeId}
													<Typography.Text type="secondary">
														{' '}
														{theme.themeId} @ {theme.version}
													</Typography.Text>
													{state.selected === `${theme.themeId}@${theme.version}` && state.selected !== state.savedSelected && (
														<StatusTag kind="warning">{t('posts.unsaved')}</StatusTag>
													)}
												</Radio>
											))}
										</Space>
									</Radio.Group>
								</Form.Item>
							)}
							{(view !== 'selection' || (candidate && selectedTheme && state.selected !== state.savedSelected && selectedTheme.configSchema)) && (
								<>
									{schemaFields.length > 0 ? (
										schemaFields.map((field) => (
											<Form.Item
												key={field.key}
												label={field.label}
												htmlFor={`theme-field-${field.key}`}
											>
												{field.type === 'boolean' ? (
													<Switch
														id={`theme-field-${field.key}`}
														checked={Boolean(configValues[field.key])}
														disabled={!editable}
														onChange={(checked) => setFieldValue(field.key, checked)}
													/>
												) : field.type === 'enum' ? (
													<Select
														id={`theme-field-${field.key}`}
														value={configValues[field.key] as string | undefined}
														disabled={!editable}
														options={(field.options ?? []).map((opt) => ({
															value: opt,
															label: opt
														}))}
														onChange={(value) => setFieldValue(field.key, value)}
														allowClear
													/>
												) : field.type === 'number' ? (
													<InputNumber
														id={`theme-field-${field.key}`}
														value={configValues[field.key] as number | undefined}
														disabled={!editable}
														onChange={(value) => setFieldValue(field.key, value)}
													/>
												) : (
													<Input
														id={`theme-field-${field.key}`}
														value={configValues[field.key] as string | undefined}
														disabled={!editable}
														placeholder={field.placeholder}
														onChange={(e) => setFieldValue(field.key, e.target.value)}
													/>
												)}
											</Form.Item>
										))
									) : (
										<Typography.Text type="secondary">{t('themes.noSchemaFields')}</Typography.Text>
									)}
									<Form.Item label={t('themes.configJson')} htmlFor="theme-config">
										<Input.TextArea
											id="theme-config"
											value={state.configText}
											onChange={(e) => store.setConfig(e.target.value)}
											disabled={!editable}
											rows={6}
											spellCheck={false}
											classNames={{ textarea: 'auto-grow-field version-text' }}
										/>
									</Form.Item>
								</>
							)}
						</Form>
						{!header && actions}
					</>
				)}
			</Panel>
		</div>
	);
}
