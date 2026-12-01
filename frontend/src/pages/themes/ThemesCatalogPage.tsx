import { useSyncExternalStore } from 'react';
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
import { useAdminQuery } from '../../lib/admin/requests';
import { listThemes, type Theme } from '../../lib/api/management';
import { t } from '../../lib/i18n/index';
import { queryChoice, queryValue, usePageQuery } from '../../lib/navigation/query';
import { sessionSnapshot, subscribeSession } from '../../lib/session/index';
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
	const authorized = session.user?.platformRole === 'admin';
	const tab = authorized ? queryChoice(params, 'tab', ['catalog', 'github'], 'catalog') : 'catalog';
	const search = (queryValue(params, 'q') ?? '').slice(0, 128);
	const catalog = useAdminQuery(listThemes, { retainOnError: true });
	const searchText = search.trim().toLowerCase();
	const entries = catalog.data?.filter((theme) =>
		[theme.name, theme.themeId, theme.version, theme.adapter, ...(theme.capabilities ?? [])].some(
			(value) => value?.toLowerCase().includes(searchText)
		)
	) ?? [];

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
			{tab === 'github' ? <ThemeSourcesTable onInstalled={catalog.reload} /> : (
				<>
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
								scroll={{ x: 650 }}
								styles={{ content: { overflowY: 'auto' } }}
								rowKey="id"
								dataSource={entries}
								pagination={false}
								expandable={{ expandedRowRender: themeDetails }}
								locale={{
									emptyText: (
										<Empty
											image={Empty.PRESENTED_IMAGE_SIMPLE}
											description={t(catalog.data.length > 0 ? 'themes.noMatches' : 'themes.emptyCatalog')}
										>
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
