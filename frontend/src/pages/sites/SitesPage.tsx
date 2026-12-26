import { contentCountItems } from '../../lib/admin/presentation';
/**
 * SitesPage: the platform-scope landing page. Lists the caller's sites with
 * provisioning state, offers in-browser site creation (basics, theme pick,
 * visibility defaulting to private), and retries failed provisioning.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Empty, Form, Input, Modal, Select } from 'antd';
import { api } from '../../lib/api/client';
import type { components } from '../../lib/api/schema';
import { useAdminMutation, useAdminQuery } from '../../lib/admin/requests';
import { siteKindText } from '../../lib/admin/presentation';
import {
	createSite,
	canEditSite,
	listThemes,
	provisionSite,
	type Site,
	type SiteCreate
} from '../../lib/api/management';
import { apiErrorKey } from '../../lib/i18n/errors';
import { currentAuthGeneration } from '../../lib/api/client';
import { t, type MessageKey } from '../../lib/i18n/index';
import { sessionSnapshot, subscribeSession } from '../../lib/session/index';
import {
	loadSiteList,
	siteListSnapshot,
	subscribeSiteList,
	upsertSite
} from '../../lib/sites/site-list';
import { ActionButton, RefreshButton, RetryButton } from 'manager-ui/buttons';
import { Panel, TablePanel } from 'manager-ui/cards';
import { usePageHeader } from 'manager-ui/forms';
import { CaddyIcon, PageLoading, StatusTag } from 'manager-ui/indicators';
import type { StatusKind } from 'manager-ui/indicators';
import { DataTable } from 'manager-ui/tables';
import { ContentStatistics } from 'manager-ui/indicators';
import { getPlatformContent } from '../../lib/api/content';
import { discardDraftOptions, useConfirmDialog } from '../../lib/ui/confirmation';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';
import { useFeedback } from '../../lib/ui/feedback';
import { allowSitePage } from '../../lib/navigation/workspace';
import {
	isVisiblePageTransitionTarget,
	pageTransitionSupported,
	usePageTransitionOrigin,
	useSharedPageTitle
} from '../../lib/navigation/pageTransition';

function managementMode(site: Site): 'platform' | 'caddy' | 'unknown' {
	if (
		'managementMode' in site &&
		(site.managementMode === 'platform' || site.managementMode === 'caddy')
	)
		return site.managementMode;
	return 'unknown';
}

type EntranceKind = 'static' | 'redirect' | 'reverse_proxy';

interface CreateForm {
	entrance?: EntranceKind;
	slug: string;
	name: string;
	description?: string;
	defaultLocale: 'zh-CN' | 'en-US';
	visibility: 'public' | 'private';
	theme?: string;
}

const creationDefaults = { defaultLocale: 'zh-CN', visibility: 'private' } as const;

function provisionKind(site: Site): StatusKind {
	if (site.provisionState === 'ready') return 'success';
	if (site.provisionState === 'failed') return 'danger';
	return 'info';
}

function SiteShortcut({ site }: { site: Site }) {
	const base = '/sites/' + encodeURIComponent(site.siteId);
	if (allowSitePage(site, 'site.public-page')) return <Link to={base + '/public-page'}>{t('sites.editPublicPage')}</Link>;
	if (allowSitePage(site, 'site.releases')) return <Link to={base + '/releases'}>{t('nav.releases')}</Link>;
	if (allowSitePage(site, 'site.caddy')) return <Link to={base + '/caddy'}>{t('nav.caddy')}</Link>;
	return null;
}

function SiteName({ siteId, name }: { siteId: string; name: string }) {
	const path = `/sites/${siteId}`;
	const titleRef = useSharedPageTitle('/sites', path);
	const link = useRef<HTMLAnchorElement>(null);
	const returning = usePageTransitionOrigin('/sites') === path;
	useLayoutEffect(() => {
		const target = link.current;
		const workspace = target?.closest('.shell-content');
		if (returning && target && isVisiblePageTransitionTarget(target) &&
			(document.activeElement === workspace || document.activeElement === document.body)) {
			target.focus({ preventScroll: true });
		}
	}, [returning]);
	return (
		<div ref={titleRef}>
			<Link ref={link} to={path} viewTransition={pageTransitionSupported(true) || undefined}>{name}</Link>
		</div>
	);
}

export default function SitesPage() {
	const navigate = useNavigate();
	const sync = useAdminMutation();
	const attachment = useAdminMutation();
	const [attachSite, setAttachSite] = useState<Site | null>(null);
	const [attachKind, setAttachKind] = useState<EntranceKind>('static');
	const entranceKinds = (['static', 'redirect', 'reverse_proxy'] as const).map((value) => ({
		value,
		label: t(
			value === 'reverse_proxy'
				? 'caddy.proxy'
				: value === 'static'
					? 'caddy.static'
					: 'caddy.redirect'
		)
	}));

	const library = useAdminQuery(getPlatformContent, { retainOnError: true });
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const siteList = useSyncExternalStore(subscribeSiteList, siteListSnapshot);
	const feedback = useFeedback();
	const [creating, setCreating] = useState(false);
	const [createOpen, setCreateOpen] = useState(false);
	const [createDirty, setCreateDirty] = useState(false);
	const [createError, setCreateError] = useState<MessageKey | null>(null);
	const [retrying, setRetrying] = useState<string | null>(null);
	const pendingCreate = useRef(false);
	const pendingProvision = useRef(false);
	const [form] = Form.useForm<CreateForm>();
	const entrance = Form.useWatch('entrance', form);
	const checkEntrance = Boolean((createOpen && entrance) || attachSite);
	const readPolicy = useCallback(
		(signal: AbortSignal) =>
			checkEntrance
				? api<components['schemas']['CaddyEntranceOptions']>(
						'GET',
						'/api/v1/admin/caddy/entrance-policy',
						{ signal }
					).then((result) => result.data)
				: Promise.resolve(null),
		[checkEntrance]
	);
	const policy = useAdminQuery(readPolicy);
	const selectedKind = attachSite ? attachKind : entrance;
	const noUpstream =
		selectedKind === 'reverse_proxy' && policy.data && policy.data.upstreams.length === 0;
	const entranceReady =
		!checkEntrance || Boolean(policy.data && !noUpstream && !policy.error && !policy.loading);
	const policyFeedback = checkEntrance && (policy.error || noUpstream) && (
		<Alert
			type="warning"
			showIcon
			title={policy.error ? t(policy.error) : t('caddy.noUpstreams')}
			action={<RetryButton onClick={policy.reload} />}
		/>
	);
	const supportsTheme = !entrance || entrance === 'static';
	const authGeneration = currentAuthGeneration();
	const confirmDiscard = useConfirmDialog(authGeneration);
	const loadThemes = useCallback(
		() => (createOpen ? listThemes() : Promise.resolve([])),
		[createOpen]
	);
	const themes = useAdminQuery(loadThemes);
	useUnsavedGuard(createOpen && (createDirty || creating));

	useEffect(() => {
		if (session.status !== 'authenticated') return;
		void loadSiteList(true);
	}, [session.status, session.user?.id, authGeneration]);

	const actions = (
		<div className="control-group">
			<RefreshButton
				loading={siteList.status === 'loading'}
				onClick={() => void loadSiteList(true)}
			/>
			{session.user?.platformRole === 'admin' && (
				<Button
					loading={sync.busy}
					onClick={() =>
						void sync.run(
							() => api('POST', '/api/v1/admin/caddy/sync'),
							() => loadSiteList(true)
						)
					}
				>
					{t('caddy.sync')}
				</Button>
			)}
			<Button type="primary" onClick={() => setCreateOpen(true)}>
				{t('sites.create')}
			</Button>
		</div>
	);
	// The shell's top bar carries the primary action when the provider is
	// present; standalone rendering (tests) keeps it local.
	const headerActive = usePageHeader({ actions });

	if (
		session.status === 'loading' ||
		(siteList.status === 'loading' && siteList.sites.length === 0)
	) {
		return <PageLoading spec="page" label={t('common.loading')} />;
	}
	async function attach(site: Site, kind: EntranceKind) {
		const generation = currentAuthGeneration();
		return attachment.run(
			() =>
				api('POST', '/api/v1/sites/' + encodeURIComponent(site.siteId) + '/caddy/entrance', {
					body: { kind }
				}),
			async () => {
				await loadSiteList(true);
				if (generation !== currentAuthGeneration()) return;
				setAttachSite(null);
				void navigate('/sites/' + site.siteId + '/caddy');
			}
		);
	}
	async function handleCreate(values: CreateForm) {
		if (pendingCreate.current || createError === 'sites.createUnknown' || !entranceReady) return;
		const ownGeneration = currentAuthGeneration();
		pendingCreate.current = true;
		setCreating(true);
		setCreateError(null);
		try {
			const body: SiteCreate = {
				slug: values.slug.trim(),
				name: values.name.trim(),
				description: values.description?.trim() ?? '',
				defaultLocale: values.defaultLocale,
				visibility: values.visibility ?? 'private'
			};
			if (values.theme && supportsTheme) {
				const [themeId, themeVersion] = values.theme.split('@');
				body.themeId = themeId;
				body.themeVersion = themeVersion;
				body.themeConfig = {};
			}
			const site = await createSite(body);
			if (ownGeneration !== currentAuthGeneration()) return;
			upsertSite(site, ownGeneration);
			setCreateOpen(false);
			if (values.entrance && site.provisionState === 'ready') {
				setAttachSite(site);
				setAttachKind(values.entrance);
				if (!(await attach(site, values.entrance)) && ownGeneration === currentAuthGeneration())
					feedback.info(t('caddy.entranceAttachFailed'));
			} else if (site.provisionState === 'ready') {
				feedback.success(t('common.saved'));
				void navigate('/sites/' + encodeURIComponent(site.siteId));
			}
		} catch (err) {
			if (ownGeneration !== currentAuthGeneration()) return;
			const key = apiErrorKey(err);
			setCreateError(key === 'error.network' ? 'sites.createUnknown' : (key ?? 'error.generic'));
		} finally {
			pendingCreate.current = false;
			if (ownGeneration === currentAuthGeneration()) setCreating(false);
		}
	}

	async function checkCreatedSite() {
		const ownGeneration = currentAuthGeneration();
		const slug = form.getFieldValue('slug').trim();
		await loadSiteList(true);
		if (ownGeneration !== currentAuthGeneration()) return;
		const latest = siteListSnapshot();
		if (latest.status !== 'ready') return;
		if (latest.sites.some((site) => site.slug === slug)) setCreateOpen(false);
		else setCreateError(null);
	}

	async function closeCreate() {
		if (pendingCreate.current) return;
		if (createDirty && !(await confirmDiscard(discardDraftOptions()))) return;
		setCreateOpen(false);
	}

	async function handleRetry(site: Site) {
		if (pendingProvision.current || !canEditSite(site)) return;
		const ownGeneration = currentAuthGeneration();
		pendingProvision.current = true;
		setRetrying(site.siteId);
		try {
			const refreshed = await provisionSite(site.siteId);
			upsertSite(refreshed, ownGeneration);
		} catch (cause) {
			if (ownGeneration === currentAuthGeneration())
				feedback.error(t(apiErrorKey(cause) ?? 'error.generic'));
		} finally {
			pendingProvision.current = false;
			if (ownGeneration === currentAuthGeneration()) setRetrying(null);
		}
	}

	const sites = siteList.sites;
	const groups = [
		{
			mode: 'platform',
			title: t('sites.platformManagement'),
			records: sites.filter((site) => managementMode(site) === 'platform')
		},
		{
			mode: 'caddy',
			title: t('sites.caddyManagement'),
			records: sites.filter((site) => managementMode(site) === 'caddy')
		},
		{
			mode: 'unknown',
			title: t('sites.unknownManagement'),
			records: sites.filter((site) => managementMode(site) === 'unknown')
		}
	].filter((group) => group.mode !== 'unknown' || group.records.length > 0);

	return (
		<div className="page-stack">
			<Panel flush={false} title={t('content.platform')}>
				{library.error && library.data && (
					<Alert
						type="warning"
						showIcon
						title={t(library.error)}
						description={t('common.staleData')}
						action={<RetryButton onClick={library.reload} />}
					/>
				)}
				{library.data ? (
					<ContentStatistics items={contentCountItems(library.data.counts)} />
				) : library.loading ? (
					<PageLoading spec="section" />
				) : (
					<Alert
						type="error"
						showIcon
						title={t(library.error ?? 'error.generic')}
						action={<RetryButton onClick={library.reload} />}
					/>
				)}
			</Panel>
			{sync.error && <Alert type="error" showIcon title={t(sync.error)} />}
			{siteList.status === 'error' && (
				<Alert
					type={sites.length > 0 ? 'warning' : 'error'}
					showIcon
					title={t('error.generic')}
					description={sites.length > 0 ? t('common.staleData') : undefined}
					action={<RetryButton onClick={() => void loadSiteList(true)} />}
				/>
			)}
			{!headerActive ? <div className="table-panel-header">{actions}</div> : null}
			{(siteList.status !== 'error' || sites.length > 0) &&
				groups.map((group) => (
					<TablePanel
						key={group.mode}
						title={
							<span className="control-group">
								{group.mode === 'caddy' && <CaddyIcon />}
								{group.title}
							</span>
						}
					>
						{group.records.length === 0 ? (
							<Empty description={t('sites.empty')} />
						) : (
							<DataTable<Site>
								scrollLabel={t('nav.sites')}
								className="sites-table"
								rowKey="siteId"
								pagination={false}
								dataSource={group.records}
								columns={[
									{
										title: t('caddy.kind'),
										sorter: (a, b) => (a.kind ?? 'theme').localeCompare(b.kind ?? 'theme'),
										render: (_, site) => siteKindText(site.kind)
									},
									{
										title: t('site.name'),
										dataIndex: 'name',
										render: (name: string, site) => (
											<>
												<SiteName siteId={site.siteId} name={name} />
												<div className="version-text subtle">{site.slug}</div>
											</>
										)
									},
									{
										title: t('site.role'),
										dataIndex: 'role',
										width: 110,
										render: (role: string) => (
											<StatusTag kind="neutral">{t(`role.${role}` as never)}</StatusTag>
										)
									},
									{
										title: t('site.visibility'),
										dataIndex: 'visibility',
										width: 100,
										render: (v: string, site) =>
											// Visibility and provisioning are platform concepts: Caddy
											// sites have neither, so show a plain dash instead of a
											// borrowed label that reads as the wrong column.
											site.kind && site.kind !== 'theme' ? (
												'—'
											) : (
												<StatusTag kind={v === 'public' ? 'warning' : 'neutral'}>
													{t(`site.visibility.${v}` as never)}
												</StatusTag>
											)
									},
									{
										title: t('site.provisionState'),
										dataIndex: 'provisionState',
										width: 190,
										render: (_: string, site) =>
											site.kind && site.kind !== 'theme' ? (
												'—'
											) : (
												<span className="control-group">
													<StatusTag kind={provisionKind(site)}>
														{t(`site.provision.${site.provisionState}` as never)}
													</StatusTag>
													{site.provisionState === 'failed' ? (
														<ActionButton
															size="small"
															loading={retrying === site.siteId}
															disabled={retrying !== null}
															disabledReason={canEditSite(site) ? undefined : t('error.forbidden')}
															onClick={() => void handleRetry(site)}
														>
															{t('sites.retryProvision')}
														</ActionButton>
													) : null}
												</span>
											)
									},
									{
										title: t('admin.actions'),
										render: (_, site) => (
											<span className="control-group">
												<SiteShortcut site={site} />
												{site.kind === 'theme' &&
													site.role === 'owner' &&
													session.user?.platformRole === 'admin' &&
													site.provisionState === 'ready' && (
														<Button
															type="link"
															onClick={() => {
																attachment.clearError();
																setAttachSite(site);
																setAttachKind('static');
															}}
														>
															{t('caddy.attachEntrance')}
														</Button>
													)}
											</span>
										)
									}
								]}
							/>
						)}
					</TablePanel>
				))}
			<Modal
				open={!!attachSite}
				title={t('caddy.attachEntrance')}
				confirmLoading={attachment.busy}
				okButtonProps={{ disabled: !entranceReady }}
				okText={t('caddy.attachEntrance')}
				onCancel={() => {
					if (!attachment.busy) setAttachSite(null);
				}}
				onOk={() => {
					if (attachSite && entranceReady) void attach(attachSite, attachKind);
				}}
			>
				{policyFeedback}
				{attachment.error && <Alert type="error" showIcon title={t(attachment.error)} />}
				<Form layout="vertical">
					<Form.Item label={t('caddy.kind')} htmlFor="attach-site-kind">
						<Select
							id="attach-site-kind"
							value={attachKind}
							options={entranceKinds}
							disabled={attachment.busy}
							onChange={setAttachKind}
						/>
					</Form.Item>
				</Form>
			</Modal>
			<Modal
				title={t('sites.createTitle')}
				open={createOpen}
				onCancel={() => void closeCreate()}
				afterClose={() => {
					setCreateDirty(false);
					setCreateError(null);
				}}
				closable={!creating}
				keyboard={!creating}
				mask={{ closable: !creating }}
				cancelButtonProps={{ disabled: creating }}
				confirmLoading={creating}
				okButtonProps={{ disabled: createError === 'sites.createUnknown' || !entranceReady }}
				onOk={() => form.submit()}
				okText={t('sites.createConfirm')}
				destroyOnHidden
			>
				{createOpen && policyFeedback}
				{createError && (
					<Alert
						type={createError === 'sites.createUnknown' ? 'warning' : 'error'}
						showIcon
						title={t(createError)}
						action={
							createError === 'sites.createUnknown' ? (
								<RefreshButton
									loading={siteList.status === 'loading'}
									onClick={() => void checkCreatedSite()}
								/>
							) : undefined
						}
						style={{ marginBottom: 16 }}
					/>
				)}
				<Form<CreateForm>
					form={form}
					layout="vertical"
					disabled={creating || createError === 'sites.createUnknown'}
					clearOnDestroy
					onFinish={handleCreate}
					initialValues={creationDefaults}
					onValuesChange={(_, values: CreateForm) =>
						setCreateDirty(
							Boolean(
								values.name || values.slug || values.description || values.theme || values.entrance
							) ||
								values.defaultLocale !== creationDefaults.defaultLocale ||
								values.visibility !== creationDefaults.visibility
						)
					}
				>
					<Form.Item
						name="name"
						label={t('site.name')}
						rules={[{ required: true, message: t('sites.nameRequired') }]}
					>
						<Input maxLength={200} />
					</Form.Item>
					<Form.Item
						name="slug"
						label={t('site.slug')}
						rules={[
							{ required: true, message: t('sites.slugRequired') },
							{
								pattern: /^[a-z0-9][a-z0-9-]{0,62}$/,
								message: t('sites.slugPattern')
							}
						]}
					>
						<Input maxLength={63} />
					</Form.Item>
					<Form.Item name="description" label={t('site.description')}>
						<Input.TextArea
							rows={3}
							maxLength={1000}
							classNames={{ textarea: 'auto-grow-field' }}
						/>
					</Form.Item>
					<div className="form-grid">
						<Form.Item name="defaultLocale" label={t('site.locale')}>
							<Select
								options={[
									{ value: 'zh-CN', label: 'zh-CN' },
									{ value: 'en-US', label: 'en-US' }
								]}
							/>
						</Form.Item>
						<Form.Item name="visibility" label={t('site.visibility')}>
							<Select
								options={[
									{ value: 'private', label: t('site.visibility.private') },
									{ value: 'public', label: t('site.visibility.public') }
								]}
							/>
						</Form.Item>
					</div>
					{session.user?.platformRole === 'admin' && (
						<Form.Item name="entrance" label={t('caddy.entrance')}>
							<Select allowClear placeholder={t('caddy.noEntrance')} options={entranceKinds} />
						</Form.Item>
					)}
					<Form.Item name="theme" hidden={!supportsTheme} label={t('sites.initialTheme')}>
						<Select
							allowClear
							placeholder="-"
							loading={themes.loading}
							disabled={Boolean(themes.error)}
							options={(themes.data ?? []).map((theme) => ({
								value: `${theme.themeId}@${theme.version}`,
								label: `${theme.name ?? theme.themeId} @ ${theme.version}`
							}))}
						/>
					</Form.Item>
					{themes.error && (
						<Alert
							type="warning"
							showIcon
							title={t(themes.error)}
							action={<RetryButton onClick={themes.reload} />}
						/>
					)}
				</Form>
			</Modal>
		</div>
	);
}
