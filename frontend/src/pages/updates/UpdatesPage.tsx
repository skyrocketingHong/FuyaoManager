import { ProgressBar } from 'manager-ui/indicators';
// Maintenance table and exact-build confirmation adapted from
// robot-platform/modules/frontend-updates/ui/src/PlatformComponentsPage.tsx.
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Descriptions, Empty } from 'antd';
import { Link } from 'react-router-dom';
import { useFeedback } from '../../lib/ui/feedback';
import { RefreshButton, RetryButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { PageTabs, usePageHeader } from 'manager-ui/forms';
import { PageLoading, StatusTag, VersionText, type StatusKind } from 'manager-ui/indicators';
import { t, type MessageKey } from '../../lib/i18n/index';
import { queryChoice, usePageQuery } from '../../lib/navigation/query';
import { useUpdateManager } from '../../lib/updates/useUpdateManager';
import { timeText } from '../../lib/admin/presentation';
import type { UpdateStatus } from '../../lib/api/updates';
import UpdateComponents, { buildLabel, decorationVersion } from './UpdateComponents';
import UpdateSettings from './UpdateSettings';
import './updates.css';

export type UpdatePageProps = {
	data: UpdateStatus;
	manager: ReturnType<typeof useUpdateManager>;
	disabled: boolean;
	onError: (error: string) => void;
};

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

function TaskReceipt({ data, showActivity }: { data: UpdateStatus; showActivity?: () => void }) {
	const compact = !!showActivity;
	const task = data.task;
	if (!task) return compact ? null : <Empty description={t('updates.noTask')} />;
	const decorations = task.component === 'decorations';
	if (compact && task.status === 'succeeded') {
		return decorations ? <Alert type="success" showIcon title={t('updates.decorationsReload')} /> : null;
	}
	const running = task.status === 'running';
	const progress = updateTaskProgress(task);
	const component = decorations ? t('updates.decorations') : task.component === 'frontend'
		? t('updates.console') : task.component === 'caddy' ? 'Caddy' : t('updates.application');
	const phase = !running ? null : decorations && task.phase === 'switching' ? t('updates.switchingDecorations')
		: t(`updates.phase.${task.phase}` as MessageKey);
	const known = data.versions.find((version) => version.commit === task.commit);
	const target = decorations ? decorationVersion(task.version ?? '') : task.component === 'caddy'
		? task.version : buildLabel({ version: task.version || known?.version, buildNumber: task.buildNumber, commit: task.commit });
	return (
		<Panel flush={false} title={t('updates.task')}
			tags={<><StatusTag kind="neutral">{component}</StatusTag>
				<StatusTag kind={taskTones[task.status]}>{t(`updates.task.${task.status}` as MessageKey)}</StatusTag></>}
			actions={compact && <Button size="small" onClick={showActivity}>{t('updates.activity')}</Button>}>
			{compact ? (
				<div className="maintenance-receipt" role="status">
					<VersionText>{task.id}</VersionText>
					{running ? phase : task.error}
				</div>
			) : (
				<Descriptions column={{ xs: 1, md: 2 }} items={[
					{ key: 'id', label: t('updates.taskId'), children: <VersionText>{task.id}</VersionText> },
					{ key: 'target', label: t('updates.targetVersion'), children: <VersionText>{target || '—'}</VersionText> },
					{ key: 'started', label: t('updates.started'), children: timeText(task.startedAt) },
					...(running ? [{ key: 'phase', label: t('updates.phase'), children: phase }] :
						[{ key: 'finished', label: t('updates.finished'), children: task.finishedAt ? timeText(task.finishedAt) : '—' }]),
					...(task.commit && !decorations && task.component !== 'caddy'
						? [{ key: 'commit', label: t('updates.target'), children: <VersionText>{task.commit}</VersionText> }] : []),
					...(task.error || (decorations && task.status === 'succeeded')
						? [{ key: 'result', label: t('updates.result'), children: task.error || t('updates.decorationsReload') }] : [])
				]} />
			)}
			{running && <div className="updates-task-progress"><ProgressBar {...progress} label={t('updates.task')} /></div>}
		</Panel>
	);
}

export default function UpdatesPage() {
	const feedback = useFeedback();
	const manager = useUpdateManager();
	const { data, busy, fresh } = manager;
	const [params, setParams] = usePageQuery();
	const requested = queryChoice(params, 'tab', ['versions', 'activity', 'settings', 'credentials'], 'versions');
	const tab = requested === 'credentials' ? 'settings' : requested;
	const [confirmationError, setConfirmationError] = useState('');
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
	const disabled =
		busy ||
		!fresh ||
		!data?.enabled ||
		data.updating ||
		data.checking ||
		data.task?.status === 'recovery_required';
	const tabs = data?.enabled && (
		<PageTabs
			value={tab}
			ariaLabel={t('nav.updates')}
			options={[
				{ value: 'versions', label: t('updates.components') },
				{ value: 'activity', label: t('updates.activity') },
				{ value: 'settings', label: t('updates.settings') }
			]}
			onChange={(value) => setParams({ tab: value === 'versions' ? null : value })}
		/>
	);
	const actions = <RefreshButton onClick={() => void manager.refresh()} disabled={busy} />;
	const inHeader = usePageHeader({ actions, leading: tabs });
	if (manager.loading && !data) return <PageLoading />;
	const props = { manager, disabled, onError: setConfirmationError };

	return (
		<div className="page-stack updates-page">
			{!inHeader && <div className="table-panel-header">{tabs}{actions}</div>}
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
			{data?.lastError && data.lastError !== data.task?.error && <Alert type="warning" showIcon title={data.lastError} />}
			{data && !data.enabled && <Empty description={t('updates.unavailable')} />}
			{data?.enabled && tab === 'versions' && <>
				{data.pinned && <Alert type="info" showIcon title={t('updates.pinnedReason')}
					action={<Button onClick={() => setParams({ tab: 'settings' })}>{t('updates.settings')}</Button>} />}
				<TaskReceipt data={data} showActivity={() => setParams({ tab: 'activity' })} />
				<UpdateComponents {...props} data={data} />
			</>}
			{data?.enabled && tab === 'activity' && <>
				<TaskReceipt data={data} />
				<Panel flush={false} title={t('updates.logs')}
					actions={<Link to="/logs?operation=managePlatformUpdates">{t('updates.audit')}</Link>}>
					{data.logs.length > 0 ? (
						<ol className="updates-logs" tabIndex={0} aria-label={t('updates.logs')}>
							{data.logs.map((line, index) => <li key={index}>{line}</li>)}
						</ol>
					) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('updates.noLogs')} />}
				</Panel>
			</>}
			{data?.enabled && tab === 'settings' && <UpdateSettings {...props} data={data} />}
		</div>
	);
}
