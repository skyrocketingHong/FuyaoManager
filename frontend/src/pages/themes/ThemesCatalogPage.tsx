import { drawerButtonOrigin } from '../../components/AnchoredDrawer';
import type { DrawerMotionOrigin } from '../../components/useAnchoredDrawerMotion';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import { Alert, Button, Descriptions, Empty, Input, Tooltip, Typography, type TableRef } from 'antd';
import DataTable from '../../components/DataTable';
import { RefreshButton, RetryButton } from '../../components/ActionButton';
import Icon from '../../components/icons/Icon';
import PageLoading from '../../components/PageLoading';
import { usePageHeader } from '../../components/PageHeader';
import { TablePanel } from '../../components/Panel';
import StatusTag from '../../components/StatusTag';
import VersionText from '../../components/VersionText';
import ThemeSourcesTable from './ThemeSourcesTable';
import type { ModalMotionOrigin } from '../../components/useAnchoredModalMotion';
import ThemeSitePicker from './ThemeSitePicker';
import ThemeVersionUsage, { ThemeVersionReferences } from './ThemeVersionUsage';
import { loadSiteList } from '../../lib/sites/site-list';
import { useAdminMutation, useAdminQuery } from '../../lib/admin/requests';
import { currentAuthGeneration } from '../../lib/api/client';
import {
	deleteThemeVersion, listThemeCatalog, themeRemovalReferences, type Theme, type ThemeVersionReference
} from '../../lib/api/management';
import { t } from '../../lib/i18n/index';
import { queryValue, usePageQuery } from '../../lib/navigation/query';
import { sessionSnapshot, subscribeSession } from '../../lib/session/index';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import { useFeedback } from '../../lib/ui/feedback';
import { useDisclosureMotion } from '../../lib/ui/useDisclosureMotion';
import { useTableRowMotion } from '../../lib/ui/useTableRowMotion';
import './themes-catalog.css';

function themeDetails(theme: Theme) {
	return (
		<div className="theme-catalog-detail">
			{theme.description && <p>{theme.description}</p>}
			<Descriptions
				column={{ xs: 1, md: 2 }}
				size="small"
				items={[
					{ key: 'adapter', label: t('themes.adapterColumn'), children: <VersionText>{theme.adapter}</VersionText> },
					{ key: 'config', label: t('themes.configColumn'), children: t(theme.configSchema ? 'themes.schemaDeclared' : 'themes.emptyConfigOnly') },
					{ key: 'input', label: t('themes.inputProtocol'), children: <VersionText>{theme.inputProtocol}</VersionText> },
					{ key: 'urls', label: t('themes.requirementsColumn'), children: theme.outputs?.urlConventions.join(', ') || '—' },
					{ key: 'artifacts', label: t('themes.artifacts'), children: theme.outputs?.requiredArtifacts.join(', ') || '—' },
					...(theme.manifestDigest ? [{
						key: 'digest',
						label: t('themes.manifestDigest'),
						span: 'filled' as const,
						children: (
							<Typography.Text className="version-text" copyable={{ text: theme.manifestDigest }}>
								{theme.manifestDigest}
							</Typography.Text>
						)
					}] : [])
				]}
			/>
		</div>
	);
}

export default function ThemesCatalogPage() {
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const [params, setParams] = usePageQuery();
	const generation = currentAuthGeneration();
	const authorized = session.status === 'authenticated' && session.user?.platformRole === 'admin';
	const sourcesFirst = queryValue(params, 'tab') === 'github';
	const search = (queryValue(params, 'q') ?? '').slice(0, 128);
	const disclosureScope = `${generation}:${search}`;
	const disclosure = useDisclosureMotion(disclosureScope);
	const [expanded, setExpanded] = useState<{ generation: number; keys: string[] }>();
	const requestedExpansion = useRef<{ scope: string; keys: string[] }>(undefined);
	const expandedKeys = expanded?.generation === generation ? expanded.keys : [];
	useLayoutEffect(() => { requestedExpansion.current = undefined; }, [disclosureScope]);
	const catalog = useAdminQuery(listThemeCatalog, { retainOnError: true });
	const [choice, setChoice] = useState<{ row: string; generation: number; open: boolean; origin: ModalMotionOrigin }>();
	const [locate, setLocate] = useState<{ row: string; generation: number }>();
	const [usage, setUsage] = useState<{ theme: Theme; generation: number; open: boolean; origin: DrawerMotionOrigin }>();
	const [removalConflict, setRemovalConflict] = useState<{
		identity: { name: string; version: string };
		generation: number;
		references: ThemeVersionReference[];
	}>();
	const conflict = removalConflict?.generation === generation ? removalConflict : undefined;
	const chosenTheme = !catalog.error && choice?.generation === generation
		? catalog.data?.themes.find((theme) => theme.id === choice.row)
		: undefined;
	const chooseSite = (theme: Theme, origin: ModalMotionOrigin) => {
		void loadSiteList(true);
		setChoice({ row: theme.id, generation, open: true, origin });
	};
	const removal = useAdminMutation();
	const confirmDialog = useConfirmDialog(`${generation}:${authorized}`);
	const feedback = useFeedback();
	const mounted = useRef(false);
	useLayoutEffect(() => {
		mounted.current = true;
		return () => { mounted.current = false; };
	}, []);
	const pendingRemovals = authorized ? catalog.data?.pendingRemovals ?? [] : [];
	const removalBlocked = catalog.loading || Boolean(catalog.error) || removal.busy;
	const searchText = search.trim().toLowerCase();
	const table = useRef<TableRef>(null);
	const captureRows = useTableRowMotion(table, searchText, `${generation}:${authorized}`);
	const entries = catalog.data?.themes.filter((theme) =>
		[theme.name, theme.themeId, theme.version, theme.adapter, ...(theme.capabilities ?? [])].some(
			(value) => value?.toLowerCase().includes(searchText)
		)
	) ?? [];
	useLayoutEffect(() => {
		if (locate?.generation !== generation || search || catalog.loading) return;
		document.getElementById(`choose-site-${locate.row}`)?.focus();
		setLocate(undefined);
	}, [locate, generation, search, catalog.loading]);

	function confirmRemoval(theme: Pick<Theme, 'id' | 'themeId' | 'version' | 'name'>) {
		if (!authorized || removalBlocked) return;
		const identity = { name: theme.name ?? theme.themeId, version: theme.version };
		const current = () => {
			const active = sessionSnapshot();
			return mounted.current && generation === currentAuthGeneration() &&
				active.status === 'authenticated' && active.user?.platformRole === 'admin' &&
				active.user.id === session.user?.id;
		};
		void confirmDialog({
			title: t('themes.removeConfirm', identity),
			content: t('themes.removeEffect'),
			okText: t('common.delete'),
			okButtonProps: { danger: true },
			cancelText: t('common.cancel'),
			onOk: async () => {
				if (!current()) return;
				await removal.run(async () => {
					setRemovalConflict(undefined);
					try {
						await deleteThemeVersion(theme.id);
					} catch (error) {
						const references = themeRemovalReferences(error);
						if (current() && references?.length) setRemovalConflict({ identity, generation, references });
						throw error;
					}
				}, () => {
					if (current()) feedback.success(t('themes.removed', identity));
				});
				if (current()) catalog.reload();
			}
		});
	}

	function toggleTheme(theme: Theme) {
		const requested = requestedExpansion.current;
		const keys = requested?.scope === disclosureScope ? requested.keys : expandedKeys;
		const next = {
			scope: disclosureScope,
			keys: keys.includes(theme.id) ? keys.filter((key) => key !== theme.id) : [...keys, theme.id]
		};
		requestedExpansion.current = next;
		disclosure.change((synchronous) => {
			if (requestedExpansion.current !== next || currentAuthGeneration() !== generation) return;
			requestedExpansion.current = undefined;
			const state = { generation, keys: next.keys };
			if (synchronous) flushSync(() => setExpanded(state));
			else setExpanded(state);
		});
	}

	function updateSearch(value: string, event?: Event) {
		captureRows(value.slice(0, 128).trim().toLowerCase(), event);
		setParams({ q: value || null }, event !== undefined);
	}

	const content = (
		<Input
			aria-label={t('themes.searchCatalog')}
			placeholder={t('themes.searchCatalog')}
			maxLength={128}
			allowClear
			value={search}
			onChange={(event) => updateSearch(event.target.value, event.nativeEvent)}
		/>
	);
	const actions = (
		<>
			{authorized && <Button href="#theme-sources">{t('themeSources.tab')}</Button>}
			<RefreshButton loading={catalog.loading} onClick={catalog.reload} />
			{authorized && catalog.data && (
				<Tooltip title={t('themes.registerHint')} placement="bottom" trigger={['hover', 'focus', 'click']}>
					<Button type="text" icon={<Icon name="info" size={16} />} aria-label={t('themes.registerHintShort')} />
				</Tooltip>
			)}
		</>
	);
	const inHeader = usePageHeader({ content, actions });
	const sources = authorized && (
		<div id="theme-sources" className="page-stack">
			<ThemeSourcesTable
				key={generation}
				onInstalled={catalog.reload}
				themes={catalog.error ? undefined : catalog.data?.themes}
				onLocateInstalled={(theme) => {
					setParams({ q: null }, true);
					setLocate({ row: theme.id, generation });
				}}
			/>
		</div>
	);

	return (
		<div className="page-stack" {...disclosure.input}>
			{!inHeader && (
				<div className="table-panel-header">
					{content}
					<div className="control-group">{actions}</div>
				</div>
			)}
			<ThemeSitePicker theme={chosenTheme} open={!!choice?.open && !!chosenTheme} origin={choice?.origin}
				onClose={() => setChoice((current) => current && { ...current, open: false })}
				onClosed={() => setChoice((current) => current?.open && chosenTheme ? current : undefined)} />
			<ThemeVersionUsage
				theme={authorized && usage?.generation === generation ? usage.theme : undefined}
				origin={usage?.origin}
				open={!!usage?.open}
				onClose={() => setUsage((current) => current && { ...current, open: false })}
				onClosed={() => setUsage((current) => authorized && current?.generation === generation && current.open ? current : undefined)}
			/>
			{sourcesFirst && sources}
			{authorized && removal.error && (
				<Alert
					type="error"
					showIcon
					title={removal.error === 'themes.inUse' && conflict
						? t('themes.usageBlocked', conflict.identity)
						: t(removal.error === 'error.generic' ? 'themes.removeFailed' : removal.error)}
					description={removal.error === 'themes.inUse' && (
						conflict ? <ThemeVersionReferences references={conflict.references} /> :
							<span>{t('themes.inUseCleanup')} <Link to="/sites">{t('nav.sites')}</Link></span>
					)}
					closable={{ onClose: removal.clearError }}
				/>
			)}
			{pendingRemovals.length > 0 && (
				<Alert
					type="warning"
					showIcon
					title={t('themes.pendingRemovals')}
					description={(
						<ul className="theme-removal-list">
							{pendingRemovals.map((theme) => (
								<li key={theme.id}>
									<span className="control-group">
										<VersionText>{theme.themeId}</VersionText>
										<VersionText>{theme.version}</VersionText>
										<RetryButton
											size="small"
											aria-label={t('themes.retryRemoval', { name: theme.themeId, version: theme.version })}
											disabled={removalBlocked}
											onClick={() => confirmRemoval(theme)}
										/>
									</span>
								</li>
							))}
						</ul>
					)}
				/>
			)}
			{catalog.error && (
				<Alert
					type="error"
					showIcon
					title={t(catalog.error)}
					description={catalog.data && t('common.staleData')}
					action={<RetryButton onClick={catalog.reload} />}
				/>
			)}
			{catalog.loading && !catalog.data && <PageLoading spec={authorized ? 'section' : 'page'} />}
			{catalog.data && (
				<TablePanel title={t('themes.registeredVersions')}>
					<DataTable<Theme>
						className="themes-table"
						tableRef={table}
						scrollLabel={t('themes.registeredVersions')}
						scroll={{ x: authorized ? 720 : 580 }}
						styles={{ content: { overflowY: 'auto' } }}
						rowKey="id"
						dataSource={entries}
						pagination={false}
						expandable={{
							expandedRowRender: themeDetails,
							expandedRowKeys: expandedKeys,
							onExpand: (_, theme) => toggleTheme(theme)
						}}
						locale={{
							emptyText: (
								<Empty
									image={Empty.PRESENTED_IMAGE_SIMPLE}
									description={t(catalog.data.themes.length > 0 ? 'themes.noMatches' : 'themes.emptyCatalog')}
								>
									{searchText && <Button onClick={() => updateSearch('')}>{t('common.clearFilters')}</Button>}
								</Empty>
							)
						}}
						columns={[
							{
								title: t('themes.themeColumn'),
								rowScope: 'row',
								sorter: (a, b) => (a.name ?? a.themeId).localeCompare(b.name ?? b.themeId),
								render: (_, theme) => (
									<div className="maintenance-identity theme-catalog-name">
										<span>{theme.name ?? theme.themeId}</span>
										{theme.name && theme.name !== theme.themeId && <VersionText className="subtle">{theme.themeId}</VersionText>}
									</div>
								)
							},
							{ title: t('themeSources.version'), width: 145, render: (_, theme) => <VersionText className="theme-catalog-version">{theme.version}</VersionText> },
							{
								title: t('themes.capabilitiesColumn'),
								dataIndex: 'capabilities',
								width: 220,
								render: (capabilities: string[]) => (
									<span className="tag-group">
										{(capabilities ?? []).map((capability) => <StatusTag key={capability} kind="neutral">{capability}</StatusTag>)}
									</span>
								)
							},
							{
								title: t('admin.actions'),
								key: 'actions',
								width: authorized ? 250 : 120,
								render: (_: unknown, theme: Theme) => (
									<div className="control-group">
										<Button id={`choose-site-${theme.id}`} size="small" disabled={!!catalog.error} onClick={(event) => {
											const pointer = 'pointerType' in event.nativeEvent ? event.nativeEvent.pointerType : undefined;
											chooseSite(theme, {
												trigger: event.currentTarget,
												surface: event.currentTarget.closest('tr') ?? undefined,
												input: event.detail === 0 ? 'keyboard' : pointer && pointer !== 'mouse' ? 'touch' : 'mouse'
											});
										}}>
											{t('themes.chooseSite')}
										</Button>
										{authorized && <Button
											size="small"
											aria-label={t('themes.usageTitle', { name: theme.name ?? theme.themeId, version: theme.version })}
											onClick={(event) => {
											const origin = drawerButtonOrigin(event, false);
											const surface = origin.element.closest('tr') ?? undefined;
											setUsage({ theme, generation, open: true, origin: { ...origin, surface } });
										}}
										>
											{t('themes.usageAction')}
										</Button>}
										{authorized && <Button
											danger
											size="small"
											aria-label={t('themes.removeVersion', { name: theme.name ?? theme.themeId, version: theme.version })}
											disabled={removalBlocked}
											onClick={() => confirmRemoval(theme)}
										>
											{t('common.delete')}
										</Button>}
									</div>
								)
							}
						]}
					/>
				</TablePanel>
			)}
			{!sourcesFirst && sources}
		</div>
	);
}
