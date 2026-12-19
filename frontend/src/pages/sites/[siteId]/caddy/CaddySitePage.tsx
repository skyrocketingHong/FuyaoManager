import { queryChoice, usePageQuery } from '../../../../lib/navigation/query';
import { useCallback, useEffect, useId, useState, useSyncExternalStore } from 'react';
import { Alert, Descriptions, Form, Select, Space, Typography } from 'antd';
import { discardDraftOptions, useConfirmDialog } from '../../../../lib/ui/confirmation';
import { useFeedback } from '../../../../lib/ui/feedback';
import { useParams } from 'react-router-dom';
import { Panel, TablePanel } from '../../../../components/Panel';
import DataTable from '../../../../components/DataTable';
import StatusTag from '../../../../components/StatusTag';
import CaddyIcon from '../../../../components/CaddyIcon';
import { useCurrentSite } from '../../../../components/layout/SiteBoundary';
import { PageTabs, usePageHeader } from '../../../../components/PageHeader';
import PageLoading from '../../../../components/PageLoading';
import ActionButton, { RefreshButton, RetryButton } from '../../../../components/ActionButton';
import { useAdminMutation, useAdminQuery } from '../../../../lib/admin/requests';
import { siteKindText, timeText } from '../../../../lib/admin/presentation';
import { useUnsavedGuard } from '../../../../lib/editing/useUnsavedGuard';
import { currentAuthGeneration } from '../../../../lib/api/client';
import {
	changeCaddyConfig,
	getCaddyConfig,
	caddyReasonKey,
	preservedCaddySettings,
	type CaddyEnvelope,
	type CaddyHistory,
	type CaddySettings
} from '../../../../lib/api/caddy';
import { loadSiteList } from '../../../../lib/sites/site-list';
import { sessionSnapshot, subscribeSession } from '../../../../lib/session/index';
import { t, type MessageKey } from '../../../../lib/i18n/index';

import EntranceFields from './EntranceFields';
import EntranceVerification from './EntranceVerification';

const equal = (first: CaddySettings, second: CaddySettings) =>
	first.compression === second.compression &&
	first.cacheControl === second.cacheControl &&
	first.securityHeaders === second.securityHeaders &&
	JSON.stringify(first.entrance) === JSON.stringify(second.entrance);
type Editor = {
	scope: string;
	settings: CaddySettings;
	baseline: CaddySettings;
	etag: string | null;
};

export default function CaddySitePage() {
	const { siteId = '' } = useParams();
	return <CaddySiteEditor key={siteId} siteId={siteId} />;
}

function CaddySiteEditor({ siteId }: { siteId: string }) {
	const site = useCurrentSite();
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const scope = `${currentAuthGeneration()}:${siteId}`;
	const confirmDialog = useConfirmDialog(scope);
	const fieldId = useId();
	const feedback = useFeedback();
	const load = useCallback((signal: AbortSignal) => getCaddyConfig(siteId, signal), [siteId]);
	const query = useAdminQuery(load);
	const mutation = useAdminMutation();
	const [view, setView] = useState<{ scope: string; response: CaddyEnvelope } | null>(null);
	const [editor, setEditor] = useState<Editor | null>(null);
	useEffect(() => {
		const response = query.data;
		if (!response || response.data.siteId !== siteId) return;
		setView({ scope, response });
		setEditor((previous) =>
			previous?.scope === scope && !equal(previous.settings, previous.baseline)
				? previous
				: {
						scope,
						settings: { ...(response.data.management?.settings ?? preservedCaddySettings) },
						baseline: { ...(response.data.management?.settings ?? preservedCaddySettings) },
						etag: response.etag
					}
		);
	}, [query.data, scope, siteId]);
	const response =
		view?.scope === scope && (!query.error || query.temporaryError) ? view.response : null;
	const config = response?.data;
	const draft = editor?.scope === scope ? editor : null;
	const dirty = !!draft && !equal(draft.settings, draft.baseline);
	const owner = session.user?.platformRole === 'admin' && site?.role === 'owner';
	const capabilities = config?.capabilities;
	const busy = mutation.busy || query.loading;
	const uncertain =
		mutation.error === 'error.network' || mutation.error === 'caddy.runtimeUncertain';
	const blocked = busy || !!query.error || uncertain;
	const managed = config?.management;
	const pending = !!managed && managed.revision !== managed.appliedRevision;
	const validated = !!managed && managed.validatedRevision === managed.revision;
	const etag = response?.etag;
	const unavailable = !owner
		? 'caddy.ownerRequired'
		: config?.unavailableReason
			? caddyReasonKey(config.unavailableReason)
			: config && !capabilities
				? 'caddy.managementUnavailable'
				: null;
	const blockedReason = uncertain
		? t('caddy.stateConflict')
		: query.error || !etag
			? t('caddy.managementUnavailable')
			: undefined;
	const validationReason =
		blockedReason ??
		(dirty ? t('caddy.saveBeforeAction') : !pending ? t('caddy.noPendingDraft') : undefined);
	useUnsavedGuard(dirty || mutation.busy);
	useEffect(() => {
		if (config?.takeoverState !== 'pending' || dirty || busy || query.error) return;
		const timer = window.setTimeout(query.reload, 3500);
		return () => window.clearTimeout(timer);
	}, [config?.takeoverState, dirty, busy, query.error, query.reload]);
	function install(saved: CaddyEnvelope) {
		if (saved.data.siteId !== siteId) throw new Error('Unexpected Caddy site response');
		setView({ scope, response: saved });
		const settings = { ...(saved.data.management?.settings ?? preservedCaddySettings) };
		setEditor({ scope, settings, baseline: settings, etag: saved.etag });
		void loadSiteList(true);
	}
	async function perform(
		action: 'draft' | 'convert' | 'validate' | 'deploy' | 'rollback',
		revision?: number
	) {
		const match = action === 'draft' ? draft?.etag : etag;
		if (!match || !owner || blocked) return;
		await mutation.run(
			() =>
				changeCaddyConfig(
					siteId,
					action,
					match,
					action === 'draft'
						? { settings: draft!.settings }
						: action === 'rollback'
							? { revision }
							: {}
				),
			(saved) => {
				install(saved);
				feedback.open({
					id: 'caddy-change',
					type: 'success',
					content: t(
						action === 'validate'
							? 'caddy.validated'
							: action === 'deploy' || action === 'rollback'
								? 'caddy.applied'
								: 'common.saved'
					)
				});
			}
		);
	}
	function confirm(action: 'convert' | 'deploy' | 'rollback', revision?: number) {
		const actionLabel = t(
			action === 'convert'
				? 'caddy.convert'
				: action === 'rollback'
					? 'caddy.rollback'
					: 'caddy.deploy'
		);
		void confirmDialog({
			title: t(
				action === 'convert'
					? 'caddy.convertTitle'
					: action === 'rollback'
						? 'caddy.rollbackTitle'
						: 'caddy.deployTitle'
			),
			content: (
				<>
					{site?.name && (
						<div>
							<strong>{site.name}</strong>
						</div>
					)}
					{t(
						action === 'convert'
							? 'caddy.convertConsequence'
							: action === 'rollback'
								? 'caddy.rollbackConsequence'
								: 'caddy.deployConsequence',
						{ revision: revision ?? managed?.revision ?? '' }
					)}
				</>
			),
			okText: actionLabel,
			cancelText: t('admin.cancel'),
			okButtonProps: { danger: action !== 'convert' },
			onOk: () => perform(action, revision)
		});
	}
	function refresh() {
		const reload = () => {
			setEditor((previous) =>
				previous ? { ...previous, settings: { ...previous.baseline } } : previous
			);
			mutation.clearError();
			query.reload();
		};
		if (dirty)
			void confirmDialog(discardDraftOptions()).then((confirmed) => {
				if (confirmed) reload();
			});
		else reload();
	}
	const actions = (
		<div className="control-group">
			<RefreshButton onClick={refresh} disabled={mutation.busy} loading={query.loading} />
			{owner && capabilities?.convert && (
				<ActionButton
					type="primary"
					onClick={() => confirm('convert')}
					disabled={busy}
					disabledReason={blockedReason}
				>
					{t('caddy.convert')}
				</ActionButton>
			)}
			{owner && capabilities?.edit && (
				<ActionButton
					type="primary"
					onClick={() => void perform('draft')}
					disabled={busy}
					disabledReason={
						blockedReason ??
						(!dirty
							? t('common.noChanges')
							: !draft?.etag
								? t('caddy.managementUnavailable')
								: undefined)
					}
				>
					{t('caddy.saveDraft')}
				</ActionButton>
			)}
			{owner && capabilities?.validate && (
				<ActionButton
					onClick={() => void perform('validate')}
					disabled={busy}
					disabledReason={validationReason}
				>
					{t('caddy.validate')}
				</ActionButton>
			)}
			{owner && capabilities?.deploy && !config?.recoverableRollbackRevision && (
				<ActionButton
					danger
					onClick={() => confirm('deploy')}
					disabled={busy}
					disabledReason={
						validationReason ?? (!validated ? t('caddy.validateBeforeDeploy') : undefined)
					}
				>
					{t('caddy.deploy')}
				</ActionButton>
			)}
		</div>
	);
	const [params, setParams] = usePageQuery();
	const tab = managed
		? queryChoice(params, 'tab', ['configuration', 'history'], 'configuration')
		: 'configuration';
	const tabs = managed && (
		<PageTabs
			value={tab}
			ariaLabel={t('nav.caddy')}
			options={[
				{ value: 'configuration', label: t('caddy.configTab') },
				{ value: 'history', label: t('caddy.history') }
			]}
			onChange={(value) => setParams({ tab: value === 'configuration' ? null : value })}
		/>
	);
	const status = managed && (
		<StatusTag kind={pending ? (validated ? 'info' : 'warning') : 'success'}>
			{t(pending ? (validated ? 'caddy.validated' : 'caddy.draft') : 'caddy.applied')}{' '}
			<code>#{managed.revision}</code>
		</StatusTag>
	);
	const header = usePageHeader({ leading: tabs, actions });
	const definition = config?.definition;
	const ownEntrance = config?.sourceKey?.startsWith('managed-');
	const activeEntrance = config?.appliedEntrance;
	const target = ownEntrance ? activeEntrance?.redirectUrl : definition?.redirect?.location;
	const targetBase = target?.split('{')[0];
	const options: {
		field: Exclude<keyof CaddySettings, 'entrance'>;
		label: MessageKey;
		values: { value: string; label: string }[];
	}[] = [
		{
			field: 'compression',
			label: 'caddy.compression',
			values: (['preserve', 'none', 'gzip', 'zstd', 'gzip_zstd'] as const).map((value) => ({
				value,
				label: t(`caddy.compression.${value}` as MessageKey)
			}))
		},
		{
			field: 'cacheControl',
			label: 'caddy.cacheControl',
			values: (['preserve', 'no_store'] as const).map((value) => ({
				value,
				label: t(value === 'preserve' ? 'caddy.preserve' : 'caddy.noStore')
			}))
		},
		{
			field: 'securityHeaders',
			label: 'caddy.securityHeaders',
			values: (['preserve', 'baseline'] as const).map((value) => ({
				value,
				label: t(value === 'preserve' ? 'caddy.preserve' : 'caddy.baselineHeaders')
			}))
		}
	];
	return (
		<div className="page-stack">
			{!header && (
				<div className="table-panel-header">
					{tabs}
					{actions}
				</div>
			)}
			{query.error && (
				<Alert
					type={config ? 'warning' : 'error'}
					showIcon
					title={t(query.error)}
					description={config ? t('common.staleData') : undefined}
					action={<RetryButton onClick={refresh} />}
				/>
			)}
			{mutation.error && (
				<Alert
					type={uncertain ? 'warning' : 'error'}
					showIcon
					title={t(mutation.error)}
					description={mutation.error === 'error.network' ? t('caddy.changeUnknown') : undefined}
					action={uncertain ? <RefreshButton onClick={refresh} /> : undefined}
				/>
			)}
			{!config && query.loading && <PageLoading label={t('common.loading')} />}
			{config && (
				<>
					{!config.present && <Alert type="warning" showIcon title={t('caddy.missing')} />}
					{config.takeoverState === 'blocked' ? (
						<Alert type="warning" showIcon title={t('caddy.takeoverBlocked')}
							description={t(caddyReasonKey(config.takeoverReason))}
							action={owner && etag && <RetryButton disabled={blocked || dirty} onClick={() =>
								void mutation.run(() => changeCaddyConfig(siteId, 'takeover', etag), install)
							} />}
						/>
					) : unavailable && <Alert type="info" showIcon title={t(unavailable)} />}
					{config.takeoverState === 'pending' && <Alert type="info" showIcon title={t('caddy.takeoverPending')} />}
					{dirty && managed && draft?.etag !== etag && (
						<Alert type="warning" showIcon title={t('caddy.draftConflict')} />
					)}
					{tab === 'configuration' && (
						<div className="workspace-grid">
							<Panel
								title={
									<span className="control-group">
										<CaddyIcon />
										{t(
											config.managementMode === 'platform'
												? 'sites.platformManagement'
												: 'sites.caddyManagement'
										)}
									</span>
								}
								className={managed && draft ? 'workspace-main' : undefined}
							>
								<Descriptions
									column={1}
									items={[
										...(config.originUrl
											? [
													{
														key: 'origin',
														label: t('caddy.entrance'),
														children:
															ownEntrance && config.capabilities.edit ? (
																<EntranceVerification
																	key={`${config.originUrl}:${config.management?.appliedRevision}`}
																	siteId={siteId}
																	originUrl={config.originUrl}
																/>
															) : (
																<a href={config.originUrl} target="_blank" rel="noreferrer">
																	{config.originUrl}
																</a>
															)
													}
												]
											: []),
										{
											key: 'kind',
											label: t('caddy.kind'),
											children: siteKindText(config.kind)
										},
										{
											key: 'hosts',
											label: t('caddy.hosts'),
											children: (
												<Space orientation="vertical">
													{(ownEntrance ? activeEntrance?.hosts : definition?.hosts)?.map(
														(host) => (
															<Typography.Text key={host} copyable>
																{host}
															</Typography.Text>
														)
													)}
												</Space>
											)
										},
										{
											key: 'listen',
											label: t('caddy.listen'),
											children: (
												<code>
													{ownEntrance ? activeEntrance?.listener : definition?.listen?.join(', ')}
												</code>
											)
										},
										...(ownEntrance
											? [
													{
														key: 'entranceStatus',
														label: t('caddy.entrance'),
														children: t(
															activeEntrance?.enabled
																? 'caddy.entranceActive'
																: 'caddy.entranceInactive'
														)
													}
												]
											: []),
										...(definition?.root
											? [
													{
														key: 'root',
														label: t('caddy.root'),
														children: <Typography.Text copyable>{definition.root}</Typography.Text>
													}
												]
											: []),
										...(target
											? [
													{
														key: 'redirect',
														label: t('caddy.target'),
														children: (
															<Space orientation="vertical">
																<code>{target}</code>
																{targetBase && /^https?:\/\//.test(targetBase) && (
																	<a href={targetBase} target="_blank" rel="noreferrer">
																		{t('caddy.openTarget')}
																	</a>
																)}
															</Space>
														)
													},
													{
														key: 'status',
														label: 'HTTP',
														children: ownEntrance
															? activeEntrance?.redirectStatus
															: definition?.redirect?.statusCode
													}
												]
											: []),
										{ key: 'sync', label: t('caddy.synced'), children: timeText(config.syncedAt) }
									]}
								/>
							</Panel>
							{managed && draft && (
								<Panel className="workspace-side" title={t('caddy.safeSettings')} tags={status}>
									<Form layout="vertical">
										{config.entranceOptions && (
											<EntranceFields
												kind={config.kind}
												options={config.entranceOptions}
												value={draft.settings.entrance}
												disabled={blocked || !owner || !capabilities?.edit}
												onChange={(entrance) =>
													setEditor((previous) =>
														previous?.scope === scope
															? { ...previous, settings: { ...previous.settings, entrance } }
															: previous
													)
												}
											/>
										)}
										{options
											.filter(
												(option) => !ownEntrance || config.settingsCapabilities?.[option.field]
											)
											.map((option) => (
												<Form.Item
													key={option.field}
													label={t(option.label)}
													htmlFor={`${fieldId}-${option.field}`}
												>
													<Select
														id={`${fieldId}-${option.field}`}
														value={draft.settings[option.field]}
														disabled={
															blocked ||
															!owner ||
															!capabilities?.edit ||
															!config.settingsCapabilities?.[option.field]
														}
														options={option.values}
														onChange={(value) =>
															setEditor((previous) =>
																previous?.scope === scope
																	? {
																			...previous,
																			settings: { ...previous.settings, [option.field]: value }
																		}
																	: previous
															)
														}
													/>
												</Form.Item>
											))}
									</Form>
									<details className="log-record-detail">
										<summary>{t('caddy.sourceDigest')}</summary>
										<Typography.Text className="version-text" copyable>
											{managed.sourceDigest}
										</Typography.Text>
									</details>
								</Panel>
							)}
						</div>
					)}
					{managed && tab === 'history' && (
						<TablePanel title={t('caddy.history')} tags={status}>
							<DataTable<CaddyHistory>
								scrollLabel={t('caddy.history')}
								rowKey="revision"
								dataSource={managed.history ?? []}
								pagination={false}
								columns={[
									{
										title: t('caddy.revision'),
										dataIndex: 'revision',
										render: (value: number) => <code>#{value}</code>
									},
									{
										title: t('admin.status'),
										dataIndex: 'status',
										render: (status: CaddyHistory['status']) => (
											<StatusTag
												kind={
													status === 'applied'
														? 'success'
														: status === 'validated'
															? 'info'
															: 'neutral'
												}
											>
												{t(`caddy.${status}` as MessageKey)}
											</StatusTag>
										)
									},
									{ title: t('admin.createdAt'), dataIndex: 'createdAt', render: timeText },
									{
										title: t('caddy.settingsColumn'),
										render: (_, item) => (
											<Space orientation="vertical" size={0}>
												{ownEntrance && (
													<span>
														{t(
															item.settings.entrance?.enabled
																? 'caddy.entranceActive'
																: 'caddy.entranceInactive'
														)}
													</span>
												)}
												{item.settings.entrance && (
													<>
														<code>
															{item.settings.entrance.hosts.join(', ')} ·{' '}
															{item.settings.entrance.listener}
														</code>
														{item.settings.entrance.redirectUrl && (
															<code>
																{item.settings.entrance.redirectStatus}{' '}
																{item.settings.entrance.redirectUrl}
																{item.settings.entrance.keepUri ? '{uri}' : ''}
															</code>
														)}
														{item.settings.entrance.upstream && (
															<span>
																{t('caddy.upstream')} <code>{item.settings.entrance.upstream}</code>
															</span>
														)}
													</>
												)}

												{options
													.filter(
														(option) => !ownEntrance || config.settingsCapabilities?.[option.field]
													)
													.map((option) => (
														<span key={option.field}>
															{t(option.label)}:{' '}
															{
																option.values.find(
																	(value) => value.value === item.settings[option.field]
																)?.label
															}
														</span>
													))}
											</Space>
										)
									},
									{
										title: t('admin.actions'),
										render: (_, item) =>
											owner &&
											capabilities?.deploy &&
											config.unavailableReason !== 'caddy_deploy_pending_record' &&
											(!config.recoverableRollbackRevision ||
												config.recoverableRollbackRevision === item.revision) &&
											item.status === 'applied' &&
											item.revision !== managed.revision ? (
												<ActionButton
													danger
													disabled={busy}
													disabledReason={
														blockedReason ?? (dirty ? t('caddy.saveBeforeAction') : undefined)
													}
													onClick={() => confirm('rollback', item.revision)}
												>
													{t('caddy.rollback')}
												</ActionButton>
											) : null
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
