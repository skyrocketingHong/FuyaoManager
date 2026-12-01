import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Button, Descriptions, Empty, Input, Tooltip, Typography } from 'antd';
import DataTable from '../../components/DataTable';
import { RefreshButton, RetryButton } from '../../components/ActionButton';
import Icon from '../../components/icons/Icon';
import PageLoading from '../../components/PageLoading';
import { PageTabs, usePageHeader } from '../../components/PageHeader';
import { TablePanel } from '../../components/Panel';
import StatusTag from '../../components/StatusTag';
import VersionText from '../../components/VersionText';
import ThemeSourcesTable from './ThemeSourcesTable';
import ThemeSitePicker from './ThemeSitePicker';
import { loadSiteList } from '../../lib/sites/site-list';
import { useAdminMutation, useAdminQuery } from '../../lib/admin/requests';
import { currentAuthGeneration } from '../../lib/api/client';
import { deleteThemeVersion, listThemeCatalog, type Theme } from '../../lib/api/management';
import { t } from '../../lib/i18n/index';
import { queryChoice, queryValue, usePageQuery } from '../../lib/navigation/query';
import { sessionSnapshot, subscribeSession } from '../../lib/session/index';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import { useFeedback } from '../../lib/ui/feedback';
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
	const tab = authorized ? queryChoice(params, 'tab', ['catalog', 'github'], 'catalog') : 'catalog';
	const search = (queryValue(params, 'q') ?? '').slice(0, 128);
	const catalog = useAdminQuery(listThemeCatalog, { retainOnError: true });
	const [choice, setChoice] = useState<{ row: string; generation: number }>();
	const chosenTheme = !catalog.error && choice?.generation === generation
		? catalog.data?.themes.find((theme) => theme.id === choice.row)
		: undefined;
	const chooseSite = (theme: Theme) => {
		void loadSiteList(true);
		setChoice({ row: theme.id, generation });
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
	const removalBlocked = catalog.loading || removal.busy;
	const searchText = search.trim().toLowerCase();
	const entries = catalog.data?.themes.filter((theme) =>
		[theme.name, theme.themeId, theme.version, theme.adapter, ...(theme.capabilities ?? [])].some(
			(value) => value?.toLowerCase().includes(searchText)
		)
	) ?? [];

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
				await removal.run(() => deleteThemeVersion(theme.id), () => {
					if (current()) feedback.success(t('themes.removed', identity));
				});
				if (current()) catalog.reload();
			}
		});
	}

	const content = (
		<div className="control-group">
			{authorized && (
				<PageTabs
					value={tab}
					ariaLabel={t('nav.themesCatalog')}
					options={[
						{ value: 'catalog', label: t('themeSources.catalog') },
						{ value: 'github', label: t('themeSources.tab') }
					]}
					onChange={(value) => setParams({ tab: value === 'catalog' ? null : value })}
				/>
			)}
			{tab === 'catalog' && (
				<Input
					aria-label={t('themes.searchCatalog')}
					placeholder={t('themes.searchCatalog')}
					maxLength={128}
					allowClear
					value={search}
					onChange={(event) => setParams({ q: event.target.value }, true)}
				/>
			)}
		</div>
	);
	const actions = tab === 'catalog' ? (
		<>
			<RefreshButton loading={catalog.loading} onClick={catalog.reload} />
			{authorized && catalog.data && (
				<Tooltip title={t('themes.registerHint')} placement="bottom" trigger={['hover', 'focus', 'click']}>
					<Button type="text" icon={<Icon name="info" size={16} />} aria-label={t('themes.registerHintShort')} />
				</Tooltip>
			)}
		</>
	) : undefined;
	const inHeader = usePageHeader({ content, actions });

	return (
		<div className="page-stack page-stack--fill">
			{!inHeader && (
				<div className="table-panel-header">
					{content}
					{actions && <div className="control-group">{actions}</div>}
				</div>
			)}
			<ThemeSitePicker theme={chosenTheme} onClose={() => setChoice(undefined)} />
			{tab === 'github' ? (
				<ThemeSourcesTable onInstalled={catalog.reload} themes={catalog.error ? [] : catalog.data?.themes ?? []} onChooseSite={chooseSite} />
			) : (
				<>
					{authorized && removal.error && (
						<Alert
							type="error"
							showIcon
							title={t(removal.error === 'error.generic' ? 'themes.removeFailed' : removal.error)}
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
					{catalog.loading && !catalog.data && <PageLoading />}
					{catalog.data && (
						<TablePanel className="fill-height">
							<DataTable<Theme>
								className="themes-table"
								scrollLabel={t('nav.themesCatalog')}
								scroll={{ x: authorized ? 760 : 650 }}
								styles={{ content: { overflowY: 'auto' } }}
								rowKey="id"
								dataSource={entries}
								pagination={false}
								expandable={{ expandedRowRender: themeDetails }}
								locale={{
									emptyText: (
										<Empty
											image={Empty.PRESENTED_IMAGE_SIMPLE}
											description={t(catalog.data.themes.length > 0 ? 'themes.noMatches' : 'themes.emptyCatalog')}
										>
											{authorized && !searchText && catalog.data.themes.length === 0 && (
												<Button onClick={() => setParams({ tab: 'github' })}>{t('themeSources.tab')}</Button>
											)}
											{searchText && <Button onClick={() => setParams({ q: null })}>{t('common.clearFilters')}</Button>}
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
									{ title: t('themeSources.version'), width: 145, render: (_, theme) => <VersionText>{theme.version}</VersionText> },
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
										title: t('themes.configColumn'),
										width: 150,
										render: (_, theme) => (
											<StatusTag kind={theme.configSchema ? 'info' : 'neutral'}>
												{t(theme.configSchema ? 'themes.schemaDeclared' : 'themes.emptyConfigOnly')}
											</StatusTag>
										)
									},
									{
										title: t('admin.actions'),
										key: 'actions',
										width: authorized ? 190 : 120,
										render: (_: unknown, theme: Theme) => (
											<div className="control-group">
												<Button size="small" disabled={!!catalog.error || removal.busy} onClick={() => chooseSite(theme)}>
													{t('themes.chooseSite')}
												</Button>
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
				</>
			)}
		</div>
	);
}
