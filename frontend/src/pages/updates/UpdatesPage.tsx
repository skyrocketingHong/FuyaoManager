import { ProgressBar } from 'manager-ui/indicators';
// Maintenance table and exact-build confirmation adapted from
// robot-platform/modules/frontend-updates/ui/src/PlatformComponentsPage.tsx.
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Descriptions, Empty, Input, Select, Switch } from 'antd';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import { useFeedback } from '../../lib/ui/feedback';
import { ActionButton, RefreshButton, RetryButton } from 'manager-ui/buttons';
import { Panel, TablePanel } from 'manager-ui/cards';
import { PageTabs, usePageHeader } from 'manager-ui/forms';
import { PageLoading, StatusTag, VersionBadge, VersionText } from 'manager-ui/indicators';
import type { StatusKind } from 'manager-ui/indicators';
import { DataTable } from 'manager-ui/tables';
import { t, type MessageKey } from '../../lib/i18n/index';
import { queryChoice, usePageQuery } from '../../lib/navigation/query';
import { compareVersions, displayVersion } from '../../lib/updates/version.mjs';
import { useUpdateManager } from '../../lib/updates/useUpdateManager';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';
import { timeText } from '../../lib/admin/presentation';
import { currentAuthGeneration } from '../../lib/api/client';
import type { UpdateAction, UpdateStatus, UpdateVersion } from '../../lib/api/updates';
import CaddyUpdatePanel from './CaddyUpdatePanel';
import DecorationUpdatePanel, { decorationVersion } from './DecorationUpdatePanel';
import './updates.css';

const versionKey = (version: UpdateVersion) => `${version.runId}:${version.commit}`;
const phasePercents: Record<string, number> = { accepted: 15, downloading: 35, preparing: 60, switching: 85 };

export function updateTaskProgress(task: NonNullable<UpdateStatus['task']>): { percent: number; status: 'active' | 'success' | 'exception' | 'normal' } {
	if (task.status === 'succeeded') return { percent: 100, status: 'success' };
	if (task.status === 'failed' || task.status === 'rolled_back') return { percent: 100, status: 'exception' };
	if (task.status === 'recovery_required') return { percent: phasePercents[task.phase] ?? 50, status: 'normal' };
	return { percent: phasePercents[task.phase] ?? 20, status: 'active' };
}

const taskTones: Record<NonNullable<UpdateStatus['task']>['status'], StatusKind> = {
	running: 'info',
	succeeded: 'success',
	failed: 'danger',
	rolled_back: 'danger',
	recovery_required: 'warning'
};

function BuildDetails({
	commit,
	buildNumber,
	runId,
	attempt
}: {
	commit: string;
	buildNumber?: string;
	runId?: number;
	attempt?: number;
}) {
	return (
		<div className="version-facts">
			{buildNumber && <VersionText>{buildNumber}</VersionText>}
			<VersionText>{commit || '—'}</VersionText>
			{runId ? (
				<span>
					{t('updates.ciRun')}{' '}
					<VersionText>
						#{runId}.{attempt ?? 1}
					</VersionText>
				</span>
			) : null}
		</div>
	);
}

export default function UpdatesPage() {
	const confirmDialog = useConfirmDialog(currentAuthGeneration());
	const feedback = useFeedback();
	const manager = useUpdateManager();
	const { data, busy, fresh } = manager;
	const [params, setParams] = usePageQuery();
	const tab = queryChoice(params, 'tab', ['versions', 'activity', 'credentials'], 'versions');
	const [token, setToken] = useState('');
	const [confirmationError, setConfirmationError] = useState('');
	useUnsavedGuard(Boolean(token));
	const lastNotice = useRef<typeof manager.note>(null);
	useEffect(() => {
		if (!manager.note) {
			lastNotice.current = null;
			return;
		}
		if (lastNotice.current === manager.note || manager.note.type !== 'success') return;
		lastNotice.current = manager.note;
		feedback.open({ id: 'updates-operation', type: manager.note.type, content: manager.note.text });
	}, [manager.note, feedback]);
	useEffect(() => setToken(''), [data?.repository, data?.channel, tab]);

	const disabled =
		busy ||
		!fresh ||
		!data?.enabled ||
		data.updating ||
		data.checking ||
		data.task?.status === 'recovery_required';
	const deployDisabled = disabled || !!data?.pinned;
	const decorationTask = data?.task?.component === 'decorations';
	const taskPhase = data?.task && (decorationTask && data.task.phase === 'switching'
		? t('updates.switchingDecorations')
		: t(`updates.phase.${data.task.phase}` as MessageKey));
	const latest = data?.versions[0];
	const currentVersion = data?.current.version ?? '';
	const canUpdate = latest && compareVersions(latest.version, currentVersion) > 0;
	// The console assets sit behind their own pointer: a console action only
	// re-points it (the service keeps running) and may install a rebuild of the
	// active console version, so the commit decides whether anything changes.
	const consoleState = data?.frontend ?? null;
	const consoleVersion = consoleState?.current.version ?? '';
	const canUpdateConsole =
		!!consoleState &&
		!!latest &&
		compareVersions(latest.version, consoleVersion) >= 0 &&
		latest.commit !== consoleState.current.commit;
	const confirm = (action: UpdateAction, version?: UpdateVersion) => {
		setConfirmationError('');
		const repository = data?.repository;
		const source = data?.channel;
		const console = action.action === 'update-frontend' || action.action === 'rollback-frontend';
		const rollback = action.action === 'rollback' || action.action === 'rollback-frontend';
		const commit = console ? consoleState?.current.commit : data?.current.commit;
		const active = console ? consoleVersion : currentVersion;
		const title = console
			? rollback ? 'updates.confirmConsoleRollback' : 'updates.confirmConsoleUpdate'
			: rollback ? 'updates.confirmRollback' : 'updates.confirmDeploy';
		const okText = console
			? rollback ? 'updates.rollbackConsole' : 'updates.updateConsole'
			: rollback ? 'updates.rollback' : 'updates.deploy';
		void confirmDialog({
			title: t(title),
			content: (
				<div className="version-facts">
					<span>{t('updates.current')} <VersionText>{displayVersion(active || t('updates.versionUnknown'))}</VersionText></span>
					{version && (
						<span>{t('updates.targetVersion')} <VersionText>{displayVersion(version.version || t('updates.versionUnknown'))}</VersionText></span>
					)}
					<span>{t(console ? 'updates.consoleNotice' : 'updates.restartNotice')}</span>
					{version && <BuildDetails {...version} />}
				</div>
			),
			okText: t(okText),
			okButtonProps: { danger: true },
			cancelText: t('common.cancel'),
			onOk: async () => {
				const current = await manager.refresh();
				const activeNow = console ? current?.frontend?.current.commit : current?.current.commit;
				if (
					!current?.enabled ||
					current.repository !== repository ||
					current.channel !== source ||
					activeNow !== commit ||
					current.updating ||
					current.checking ||
					current.task?.status === 'recovery_required' ||
					current.pinned ||
					(action.action === 'deploy' &&
						!current.versions.some(
							(v) => v.runId === action.runId && v.commit === action.commit
						)) ||
					(action.action === 'rollback' && current.previous?.commit !== version?.commit) ||
					(action.action === 'rollback-frontend' && current.frontend?.previous?.commit !== version?.commit)
				) {
					setConfirmationError(t('updates.changed'));
					return;
				}
				await manager.run(action);
			}
		});
	};
	const deploy = (version: UpdateVersion) =>
		confirm({ action: 'deploy', runId: version.runId, commit: version.commit }, version);
	const tabs = data?.enabled && (
		<PageTabs
			value={tab}
			ariaLabel={t('nav.updates')}
			options={[
				{ value: 'versions', label: t('updates.buildsTab') },
				{ value: 'activity', label: t('updates.activity') },
				{ value: 'credentials', label: t('updates.credentials') }
			]}
			onChange={(value) => setParams({ tab: value === 'versions' ? null : value })}
		/>
	);
	const actions = (
		<div className="control-group">
			<RefreshButton onClick={() => void manager.refresh()} disabled={busy} />
			<Button
				onClick={() => void manager.run({ action: 'check' })}
				disabled={disabled}
				loading={busy}
			>
				{t('updates.check')}
			</Button>
			<ActionButton
				type="primary"
				disabled={deployDisabled || !canUpdate}
				disabledReason={data?.pinned ? t('updates.pinnedReason') : undefined}
				onClick={() => latest && deploy(latest)}
			>
				{t('updates.update')}
			</ActionButton>
		</div>
	);
	const inHeader = usePageHeader({ actions, content: tabs });

	if (manager.loading && !data) return <PageLoading />;
	return (
		<div className="page-stack page-stack--fill updates-page">
			{!inHeader && (
				<div className="table-panel-header">
					{tabs}
					{actions}
				</div>
			)}
			{manager.error && (
				<Alert
					type="warning"
					showIcon
					title={manager.error}
					description={data && t('common.staleData')}
					action={<RetryButton onClick={() => void manager.refresh()} />}
				/>
			)}
			{confirmationError && <Alert type="warning" showIcon title={confirmationError} />}
			{manager.note?.type === 'warning' && <Alert type="warning" showIcon title={manager.note.text} />}
			{data?.lastError && <Alert type="warning" showIcon title={data.lastError} />}
			{data && !data.enabled && <Empty description={t('updates.unavailable')} />}
			{data?.enabled && tab === 'versions' && (
				<>
					<Panel flush={false}
						title={t('updates.console')}
						actions={
							consoleState && (
								<div className="control-group">
									<Button
										danger
										disabled={deployDisabled || !consoleState.previous}
										onClick={() => confirm({ action: 'rollback-frontend' }, consoleState.previous ?? undefined)}
									>
										{t('updates.rollbackConsole')}
									</Button>
									<ActionButton
										type="primary"
										disabled={deployDisabled || !canUpdateConsole}
										disabledReason={data.pinned ? t('updates.pinnedReason') : undefined}
										onClick={() => latest && confirm({ action: 'update-frontend' }, latest)}
									>
										{t('updates.updateConsole')}
									</ActionButton>
								</div>
							)
						}
					>
						{consoleState ? (
							<Descriptions
								column={{ xs: 1, sm: 2, xl: 3 }}
								items={[
									{
										key: 'current',
										label: t('updates.current'),
										children: (
											<VersionBadge
												version={displayVersion(consoleVersion || t('updates.versionUnknown'))}
												details={<BuildDetails {...consoleState.current} />}
											/>
										)
									},
									{
										key: 'latest',
										label: t('updates.latest'),
										children: latest ? (
											<VersionBadge
												version={displayVersion(latest.version || t('updates.versionUnknown'))}
												details={<BuildDetails {...latest} />}
											/>
										) : t(data.lastCheck ? 'updates.noBuilds' : data.checking ? 'updates.checking' : 'updates.notChecked')
									},
									{
										key: 'previous',
										label: t('updates.previousConsole'),
										children: consoleState.previous ? (
											<VersionBadge
												version={displayVersion(consoleState.previous.version || t('updates.versionUnknown'))}
												details={<BuildDetails {...consoleState.previous} />}
											/>
										) : t('updates.noPrevious')
									}
								]}
							/>
						) : (
							<p className="subtle">{t('updates.consoleFollows')}</p>
						)}
					</Panel>
					<Panel flush={false} title={t('updates.application')}>
						<Descriptions
							column={{ xs: 1, sm: 2, xl: 3 }}
							items={[
								{
									key: 'current',
									label: t('updates.current'),
									children: (
										<VersionBadge
											version={displayVersion(currentVersion || t('updates.versionUnknown'))}
											details={<BuildDetails {...data.current} />}
										/>
									)
								},
								{
									key: 'latest',
									label: t('updates.latest'),
									children: latest ? (
										<VersionBadge
											version={displayVersion(latest.version || t('updates.versionUnknown'))}
											details={<BuildDetails {...latest} />}
										/>
									) : t(data.lastCheck ? 'updates.noBuilds' : data.checking ? 'updates.checking' : 'updates.notChecked')
								},
								{
									key: 'supervisor',
									label: t('updates.manager'),
									children: (
										<VersionBadge
											version={displayVersion(data.managerVersion || t('updates.versionUnknown'))}
											details={<BuildDetails commit={data.managerCommit} />}
										/>
									)
								}
							]}
						/>
					</Panel>
					<CaddyUpdatePanel manager={manager} disabled={disabled} />
					<DecorationUpdatePanel manager={manager} disabled={disabled} onError={setConfirmationError} />
					<Panel flush={false} title={t('updates.policy')}>
						<div className="maintenance-controls">
							<label>
								<span>{t('updates.channel')}</span>
								<Select<'main' | 'dev'>
									aria-label={t('updates.channel')}
									value={data.channel as 'main' | 'dev'}
									disabled={disabled}
									options={[
										{ value: 'main', label: t('updates.main') },
										{ value: 'dev', label: t('updates.dev') }
									]}
									onChange={(channel) => void manager.run({ action: 'channel', channel })}
								/>
							</label>
							<label>
								<span>{t('updates.auto')}</span>
								<Switch
									checked={data.auto}
									disabled={disabled}
									onChange={(on) => {
										if (!on) void manager.run({ action: 'auto', on });
										else
											void confirmDialog({
												title: t('updates.auto'),
												content: t('updates.autoNotice'),
												okText: t('updates.enableAuto'),
												cancelText: t('common.cancel'),
												onOk: () => manager.run({ action: 'auto', on }).then(() => undefined)
											});
									}}
								/>
							</label>
							<label>
								<span>{t('updates.pin')}</span>
								<Switch
									checked={data.pinned}
									disabled={disabled}
									onChange={(on) => void manager.run({ action: 'pin', on })}
								/>
							</label>
						</div>
					</Panel>
					{data.task && (
						<Panel flush={false}
							title={t('updates.task')}
							tags={
								<>
									{data.task.component === 'decorations' && <StatusTag kind="neutral">{t('updates.decorations')}</StatusTag>}
									{data.task.component === 'caddy' && <StatusTag kind="neutral">Caddy</StatusTag>}
									{data.task.component === 'frontend' && <StatusTag kind="neutral">{t('updates.console')}</StatusTag>}
									<StatusTag kind={taskTones[data.task.status]}>{t(`updates.task.${data.task.status}` as MessageKey)}</StatusTag>
								</>
							}
							actions={<Button size="small" onClick={() => setParams({ tab: 'activity' })}>{t('updates.activity')}</Button>}
						>
							<div className="maintenance-receipt" role="status">
								<VersionText>{data.task.id}</VersionText>
								{taskPhase}
								{decorationTask && data.task.status === 'succeeded' && <span>{t('updates.decorationsReload')}</span>}
							</div>
							<div className="updates-task-progress">
								<ProgressBar percent={updateTaskProgress(data.task).percent} status={updateTaskProgress(data.task).status} label={t('updates.task')} />
							</div>
						</Panel>
					)}
					<TablePanel
						className="fill-height"
						title={t('updates.versions')}
						actions={
							<Button
								danger
								size="small"
								disabled={deployDisabled || !data.previous}
								onClick={() => confirm({ action: 'rollback' }, data.previous ?? undefined)}
							>
								{t('updates.rollback')}
							</Button>
						}
					>
						<DataTable<UpdateVersion>
							className="repository-table"
							scroll={{ x: 610 }}
							styles={{ content: { overflowY: 'auto' } }}
							rowKey={versionKey}
							scrollLabel={t('updates.versions')}
							dataSource={data.versions}
							pagination={false}
							locale={{
								emptyText: (
									<Empty
										image={Empty.PRESENTED_IMAGE_SIMPLE}
										description={t(data.lastCheck ? 'updates.noBuilds' : data.checking ? 'updates.checking' : 'updates.notChecked')}
									/>
								)
							}}
							columns={[
								{
									title: t('updates.buildsTab'),
									dataIndex: 'version',
									render: (_, item) => (
										<VersionBadge
											version={displayVersion(item.version || t('updates.versionUnknown'))}
											details={<BuildDetails {...item} />}
										/>
									)
								},
								{
									title: t('admin.status'),
									render: (_, item) =>
										item.commit === data.current.commit ? (
											<StatusTag kind="success">{t('updates.activeVersion')}</StatusTag>
										) : item.version === currentVersion ? (
											<StatusTag kind="neutral">{t('updates.sameVersion')}</StatusTag>
										) : (
											'—'
										)
								},
								{ title: t('audit.time'), dataIndex: 'createdAt', render: timeText },
								{
									title: t('admin.actions'),
									render: (_, item) => (
										<Button
											size="small"
											disabled={deployDisabled || item.commit === data.current.commit}
											onClick={() => deploy(item)}
										>
											{t('updates.deploy')}
										</Button>
									)
								}
							]}
						/>
					</TablePanel>
				</>
			)}
			{data?.enabled && tab === 'activity' && (
				<>
					<Panel flush={false} title={t('updates.task')}>
						{data.task ? (
							<Descriptions
								column={{ xs: 1, md: 2 }}
								items={[
									{
										key: 'id',
										label: t('updates.taskId'),
										children: <VersionText>{data.task.id}</VersionText>
									},
									{
										key: 'status',
										label: t('updates.status'),
										children: (
											<StatusTag kind={taskTones[data.task.status]}>
												{t(`updates.task.${data.task.status}` as MessageKey)}
											</StatusTag>
										)
									},
									{
										key: 'target',
										label: t(data.task.component === 'decorations' ? 'updates.targetVersion' : 'updates.target'),
										children: data.task.component === 'decorations' ? (
											<VersionText>{t('updates.decorations')} {decorationVersion(data.task.version ?? '')}</VersionText>
										) : data.task.component === 'caddy' ? <VersionText>Caddy {data.task.version}</VersionText> : (
											<VersionBadge
												version={displayVersion(
													data.task.version ||
													data.versions.find((v) => v.commit === data.task?.commit)?.version ||
													t('updates.versionUnknown')
												)}
												details={<BuildDetails commit={data.task.commit} />}
											/>
										)
									},
									{
										key: 'phase',
										label: t('updates.phase'),
										children: taskPhase
									},
									{ key: 'result', label: t('updates.result'), children: data.task.error || (decorationTask && data.task.status === 'succeeded' ? t('updates.decorationsReload') : '—') }
								]}
							/>
						) : (
							<Empty description={t('updates.noTask')} />
						)}
					</Panel>
					<Panel flush={false} title={t('updates.logs')}>
						{data.logs.length > 0 ? (
							<ol className="updates-logs" tabIndex={0} aria-label={t('updates.logs')}>
								{data.logs.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}
							</ol>
						) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('updates.noLogs')} />}
					</Panel>
				</>
			)}
			{data?.enabled && tab === 'credentials' && (
				<Panel flush={false} title={t('updates.credentials')}>
					<form
						className="updates-token"
						onSubmit={(event) => {
							event.preventDefault();
							if (disabled || !token) return;
							void manager.run({ action: 'token', token }).then((ok) => {
								if (ok) setToken('');
							});
						}}
					>
						<label htmlFor="github-update-token">{t('updates.token')}</label>
						<p id="github-update-token-hint" className="subtle">
							{t(data.tokenSet ? 'updates.tokenSet' : 'updates.publicAccess')}
						</p>
						<Input.Password
							id="github-update-token"
							aria-describedby="github-update-token-hint"
							autoComplete="off"
							value={token}
							maxLength={512}
							onChange={(event) => setToken(event.target.value)}
							disabled={disabled}
						/>
						<Button type="primary" htmlType="submit" disabled={disabled || !token}>
							{t('common.save')}
						</Button>
						<Button
							disabled={disabled || !data.tokenSet}
							danger
							onClick={() => void confirmDialog({
								title: t('updates.clearToken'),
								content: t('updates.clearTokenNotice', { repo: data.repository }),
								okText: t('updates.clearToken'),
								cancelText: t('common.cancel'),
								okButtonProps: { danger: true },
								onOk: async () => {
									setConfirmationError('');
									const current = await manager.refresh();
									if (
										!current?.enabled ||
										current.repository !== data.repository ||
										!current.tokenSet ||
										current.updating ||
										current.checking ||
										current.task?.status === 'recovery_required'
									) {
										setConfirmationError(t('updates.credentialsChanged'));
										return;
									}
									await manager.run({ action: 'token', token: '' });
								}
							})}
						>
							{t('updates.clearToken')}
						</Button>
					</form>
				</Panel>
			)}
		</div>
	);
}
