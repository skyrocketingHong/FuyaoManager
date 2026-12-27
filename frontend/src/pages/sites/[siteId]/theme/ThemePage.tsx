import DeployThemeButton from '../delivery/DeployThemeButton';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
import { RetryButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { usePageHeader } from 'manager-ui/forms';
import { PageLoading, StatusTag } from 'manager-ui/indicators';
import { useRefreshCurrentSite } from '../../../../components/layout/SiteBoundary';
import { useAdminMutation } from '../../../../lib/admin/requests';
import { parseContentTarget } from '../../../../lib/api/content-workflow';
import { createBuild } from '../../../../lib/api/management';
import { loadSiteList } from '../../../../lib/sites/site-list';
import { ThemeSelection, supportsGlass } from '../../../../lib/themes/theme-selection';
import { useUnsavedGuard } from '../../../../lib/editing/useUnsavedGuard';
import { configTextFromFields, fieldsFromSchema } from '../../../../lib/themes/schemaForm';
import { usePageQuery } from '../../../../lib/navigation/query';
import { t } from '../../../../lib/i18n/index';

const GlassEditor = lazy(() => import('./GlassEditor'));

export default function ThemePage() {
	const { siteId } = useParams<{ siteId: string }>();
	const navigate = useNavigate();
	const refreshSite = useRefreshCurrentSite();
	const [query, setQuery] = usePageQuery();
	const target = parseContentTarget(query);
	const lifetime = useRef(0);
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
	useLayoutEffect(() => () => { lifetime.current++; }, [store, candidate]);

	const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
	const phase = state.phase;
	const editable = store.editable();
	const preview = useAdminMutation();
	useUnsavedGuard(editable && store.dirty(), () => !store.dirty());

	// Visual fields for the selected theme's declared config schema. The
	// JSON view and the form edit the same store state (configText).
	const selectedTheme = state.themes.find((th) => `${th.themeId}@${th.version}` === state.selected);
	const glass = supportsGlass(selectedTheme);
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
	async function saveSelection(clearCandidate = false) {
		const scope = lifetime.current;
		await store.save();
		if (scope !== lifetime.current || store.getSnapshot().phase.kind !== 'saved') return false;
		refreshSite?.();
		void loadSiteList(true);
		if (clearCandidate && candidate && !store.dirty()) setQuery({ tab: 'theme', candidate: null, version: null }, true);
		return true;
	}
	const saveBlocked = !editable || phase.kind === 'loading' || (phase.kind === 'conflict' && !phase.synced);
	const actions = (
		<div className="control-group">
		<Link to="/themes">{t('nav.themesCatalog')}</Link>
		<Button
			type="primary"
			loading={phase.kind === 'saving'}
			disabled={saveBlocked || state.selected === null || !store.dirty() || preview.busy}
			onClick={() => void saveSelection(true)}
		>
			{t('themes.save')}
		</Button>
		{siteId && editable && selectedTheme && (
			<Button
				loading={preview.busy}
				disabled={saveBlocked || target === null || phase.kind === 'saving' || preview.error === 'error.conflict'}
				onClick={() => void preview.run(async () => {
					if (target === null) return null;
					if (store.dirty() && !(await saveSelection())) return null;
					const saved = store.getSnapshot();
					if (store.dirty() || saved.savedSelected !== state.selected || !saved.revision) return null;
					return createBuild(siteId, target, saved.revision);
				}, (build) => {
					if (build) setQuery({ tab: 'activity', buildId: build.id, candidate: null, version: null, filter: null });
				})}
			>
				{t(store.dirty() ? 'delivery.saveAndPreview' : 'delivery.buildPreview')}
			</Button>
		)}
		{siteId && state.site?.workspace?.deployable && selectedTheme && editable && target === undefined && <DeployThemeButton
			key={siteId}
			siteId={siteId}
			saveFirst={store.dirty()}
			disabled={saveBlocked || phase.kind === 'saving' || preview.busy}
			draft={{
			label: `${selectedTheme.themeId} @ ${selectedTheme.version}`,
			save: async () => {
				if (store.dirty() && !(await saveSelection())) return null;
				const saved = store.getSnapshot();
				if (store.dirty() || !saved.revision || saved.savedSelected !== state.selected) return null;
				return { themeId: selectedTheme.themeId, themeVersion: selectedTheme.version, themeSelectionRevision: saved.revision };
			}
		}} />}
		</div>
	);
	const header = usePageHeader({ actions });

	return (
		<div className="page-stack">
			{target === null && <Alert type="error" showIcon title={t('delivery.invalidTarget')} />}
			{preview.error && <Alert
				type="error"
				showIcon
				title={t(preview.error)}
				action={preview.error === 'error.conflict' && siteId ? (
					<Button onClick={() => void store.syncAfterConflict(siteId).then(preview.clearError)}>{t('settings.conflictAction')}</Button>
				) : undefined}
			/>}
			<Panel flush={false}>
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
							{state.themes.length ? (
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
							) : <Typography.Text type="secondary">{t('themes.emptyCatalog')}</Typography.Text>}
							{selectedTheme && (
								<>
									{glass && (
										<Suspense fallback={<PageLoading spec="section" label={t('common.loading')} />}>
											<GlassEditor
												key={state.selected}
												text={state.configText}
												baseline={store.savedConfig()}
												disabled={!editable}
												onChange={(value) => store.setConfig(value)}
											/>
										</Suspense>
									)}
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
										!glass && <Typography.Text type="secondary">{t('themes.noSchemaFields')}</Typography.Text>
									)}
									<Form.Item label={t('themes.configJson')} htmlFor="theme-config">
										<Input.TextArea
											id="theme-config"
											value={state.configText}
											onChange={(e) => store.setConfig(e.target.value)}
											disabled={!editable}
											rows={glass ? 4 : 6}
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
