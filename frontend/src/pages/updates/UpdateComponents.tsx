import { useState, type ReactNode } from 'react';
import { Button, Dropdown, Empty, Space, type MenuProps } from 'antd';
import { Link } from 'react-router-dom';
import { version as bundledVersion } from 'fuyao-decorations/package.json';
import { TablePanel } from 'manager-ui/cards';
import { AnchoredDrawer } from 'manager-ui/forms';
import { StatusTag, VersionBadge, VersionText } from 'manager-ui/indicators';
import { DataTable } from 'manager-ui/tables';
import Icon from '../../components/icons/Icon';
import { currentAuthGeneration } from '../../lib/api/client';
import { t } from '../../lib/i18n';
import { timeText } from '../../lib/admin/presentation';
import { compareVersions, displayVersion } from '../../lib/updates/version.mjs';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import type { UpdateAction, UpdateVersion } from '../../lib/api/updates';
import type { UpdatePageProps } from './UpdatesPage';

const versionKey = (version: UpdateVersion) => `${version.runId}:${version.commit}`;

export function decorationVersion(version: string) {
	return version ? displayVersion(version) : t('updates.bundledDecorations', { version: displayVersion(bundledVersion) });
}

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

export function buildLabel(version: { version?: string; buildNumber?: string; commit: string }) {
	const label = displayVersion(version.version || t('updates.versionUnknown'));
	const identity = version.buildNumber || version.commit.slice(0, 8);
	return identity ? `${label} (${identity})` : label;
}

function build(version?: UpdateVersion | null) {
	return version ? <VersionBadge version={buildLabel(version)}
		details={<BuildDetails {...version} />} /> : '—';
}

type Row = {
	id: 'app' | 'frontend' | 'caddy' | 'decorations';
	label: string;
	current: ReactNode;
	latest: ReactNode;
	checked?: string;
	available?: boolean;
	unmanaged?: string;
	details?: ReactNode;
	check?: 'check' | 'check-caddy' | 'check-decorations';
	checkLabel?: string;
	install?: () => void;
	installLabel?: string;
	rollback?: () => void;
	rollbackLabel?: string;
};

export default function UpdateComponents({ data, manager, disabled, onError }: UpdatePageProps) {
	const [drawer, setDrawer] = useState<Row['id'] | 'builds'>();
	const confirmDialog = useConfirmDialog(currentAuthGeneration());
	const locked = disabled || data.pinned;
	const latest = data.versions[0];
	const currentVersion = data.current.version ?? '';
	const canUpdate = latest && latest.commit !== data.current.commit && compareVersions(latest.version, currentVersion) > 0;
	// The console assets sit behind their own pointer: a console action only
	// re-points it (the service keeps running) and may install a rebuild of the
	// active console version, so the commit decides whether anything changes.
	const consoleState = data.frontend ?? null;
	const consoleVersion = consoleState?.current.version ?? '';
	const canUpdateConsole =
		!!consoleState &&
		!!latest &&
		compareVersions(latest.version, consoleVersion) >= 0 &&
		latest.commit !== consoleState.current.commit;
	const confirm = (action: UpdateAction, version?: UpdateVersion) => {
		onError('');
		const repository = data.repository;
		const source = data.channel;
		const console = action.action === 'update-frontend' || action.action === 'rollback-frontend';
		const rollback = action.action === 'rollback' || action.action === 'rollback-frontend';
		const commit = console ? consoleState?.current.commit : data.current.commit;
		const active = console ? consoleState?.current : data.current;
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
					<span>{t('updates.current')} <VersionText>{active ? buildLabel(active) : '—'}</VersionText></span>
					{version && (
						<span>{t('updates.targetVersion')} <VersionText>{buildLabel(version)}</VersionText></span>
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
					(action.action === 'update-frontend' && (
						current.versions[0]?.commit !== action.commit ||
						current.versions[0]?.runId !== action.runId ||
						current.versions[0]?.attempt !== version?.attempt ||
						current.versions[0]?.version !== version?.version
					)) ||
					current.updating ||
					current.checking ||
					current.task?.status === 'recovery_required' ||
					current.pinned ||
					(action.action === 'deploy' &&
						!current.versions.some(
							(v) => v.runId === action.runId && v.commit === action.commit && v.attempt === version?.attempt
						)) ||
					(action.action === 'rollback' && current.previous?.commit !== version?.commit) ||
					(action.action === 'rollback-frontend' && current.frontend?.previous?.commit !== version?.commit)
				) {
					setDrawer(undefined);
					onError(t('updates.changed'));
					return;
				}
				setDrawer(undefined);
				await manager.run(action);
			}
		});
	};
	const deploy = (version: UpdateVersion) =>
		confirm({ action: 'deploy', runId: version.runId, commit: version.commit }, version);
	const pack = data.decorations;
	const order = compareVersions(pack?.latest ?? '', pack?.current || bundledVersion);
	const installable = order > 0 || (!!pack && !pack.current && order === 0);

	function switchPackage(action: 'update-decorations' | 'rollback-decorations') {
		if (!pack || locked) return;
		const rollback = action === 'rollback-decorations';
		const version = rollback ? pack.previous : pack.latest;
		const label = t(rollback ? 'updates.rollbackDecorations' : 'updates.updateDecorations');
		onError('');
		void confirmDialog({
			title: label,
			content: <div className="version-facts">
				<span>{t('updates.current')} <VersionText>{decorationVersion(pack.current)}</VersionText></span>
				<span>{t('updates.targetVersion')} <VersionText>{decorationVersion(version)}</VersionText></span>
				<span>{t('updates.decorationNotice')}</span>
			</div>,
			okText: label,
			okButtonProps: { danger: rollback },
			cancelText: t('common.cancel'),
			onOk: async () => {
				const status = await manager.refresh();
				const next = status?.decorations;
				if (!status?.enabled || status.updating || status.checking || status.pinned ||
					status.task?.status === 'recovery_required' || !next || next.current !== pack.current ||
					(rollback ? !next.canRollback || next.previous !== version : next.latest !== version)) {
					onError(t('updates.changed'));
					return;
				}
				await manager.run({ action, currentVersion: pack.current, version });
			}
		});
	}

	const caddy = data.caddy;
	const stable = /^\d+\.\d+\.\d+$/;
	const canUpdateCaddy = caddy && stable.test(caddy.current) && stable.test(caddy.latest)
		&& compareVersions(caddy.latest, caddy.current) > 0;

	function updateCaddy() {
		if (!caddy || locked) return;
		onError('');
		void confirmDialog({
			title: t('updates.updateCaddy'),
			content: t('updates.caddyRestart', { current: caddy.current, target: caddy.latest }),
			okText: t('updates.updateCaddy'),
			okButtonProps: { danger: true },
			cancelText: t('common.cancel'),
			onOk: async () => {
				const status = await manager.refresh();
				if (!status?.enabled || status.pinned || status.updating || status.checking ||
					status.task?.status === 'recovery_required' || status.caddy?.current !== caddy.current ||
					status.caddy.latest !== caddy.latest) {
					onError(t('updates.changed'));
					return;
				}
				await manager.run({ action: 'update-caddy', currentVersion: caddy.current, version: caddy.latest });
			}
		});
	}

	const rows: Row[] = [
		{
			id: 'app', label: t('updates.application'), current: build(data.current), latest: build(latest),
			checked: data.lastCheck, available: canUpdate,
			check: 'check', checkLabel: t('updates.check'),
			install: canUpdate ? () => deploy(latest) : undefined, installLabel: t('updates.update'),
			rollback: data.previous ? () => confirm({ action: 'rollback' }, data.previous!) : undefined,
			rollbackLabel: t('updates.rollback'),
			details: <>
				<span>{t('updates.channel')} {data.channel}</span>
				<span>{t('updates.previous')} {build(data.previous)}</span>
				<span>{t('updates.manager')} <VersionBadge
					version={buildLabel({ version: data.managerVersion, buildNumber: data.managerBuildNumber, commit: data.managerCommit })}
					details={<BuildDetails commit={data.managerCommit} />} /></span>
				<Link to="/server?tab=releases">{t('storage.title')}</Link>
			</>
		},
		{
			id: 'frontend', label: t('updates.console'), current: build(consoleState?.current ?? data.current),
			latest: build(latest), checked: data.lastCheck, available: canUpdateConsole,
			unmanaged: !consoleState ? t('updates.follows') : undefined,
			install: canUpdateConsole ? () => confirm({ action: 'update-frontend', runId: latest.runId, commit: latest.commit }, latest) : undefined,
			installLabel: t('updates.updateConsole'),
			rollback: consoleState?.previous ? () => confirm({ action: 'rollback-frontend' }, consoleState.previous!) : undefined,
			rollbackLabel: t('updates.rollbackConsole'),
			details: consoleState ? <>
				<span>{t('updates.previousConsole')} {build(consoleState.previous)}</span>
				<span>{t('updates.consoleNotice')}</span>
			</> : t('updates.consoleFollows')
		},
		{
			id: 'caddy', label: 'Caddy', current: <VersionText>{caddy?.current || '—'}</VersionText>,
			latest: <VersionText>{caddy?.latest || '—'}</VersionText>, checked: caddy?.checkedAt,
			unmanaged: !caddy ? t('updates.hostManaged') : undefined, available: canUpdateCaddy,
			check: caddy && 'check-caddy', checkLabel: t('updates.checkCaddy'),
			install: canUpdateCaddy ? updateCaddy : undefined, installLabel: t('updates.updateCaddy'),
			details: <>
				{!caddy && <span>{t('updates.caddyUnmanaged')}</span>}
				<Link to="/caddy">{t('nav.caddyApps')}</Link>
			</>
		},
		{
			id: 'decorations', label: t('updates.decorations'),
			current: <VersionText>{pack ? decorationVersion(pack.current) : '—'}</VersionText>,
			latest: <VersionText>{pack?.latest ? displayVersion(pack.latest) : '—'}</VersionText>,
			checked: pack?.checkedAt, unmanaged: !pack ? t('updates.unmanaged') : undefined, available: installable,
			check: pack && 'check-decorations', checkLabel: t('updates.checkDecorations'),
			install: installable ? () => switchPackage('update-decorations') : undefined,
			installLabel: t('updates.updateDecorations'),
			rollback: pack?.canRollback ? () => switchPackage('rollback-decorations') : undefined,
			rollbackLabel: t('updates.rollbackDecorations'),
			details: <>
				{!pack && <span>{t('updates.decorationsUnmanaged')}</span>}
				{pack?.canRollback && <span>{t('updates.previousDecorations')} <VersionText>{decorationVersion(pack.previous)}</VersionText></span>}
				<Link to="/appearance?tab=decorations">{t('updates.displaySettings')}</Link>
			</>
		}
	];

	function status(row: Row) {
		if (row.unmanaged) return <StatusTag kind="neutral">{row.unmanaged}</StatusTag>;
		if ((data.task?.component ?? 'app') === row.id) {
			if (data.updating) return <StatusTag kind="info">{t('updates.running')}</StatusTag>;
			if (data.task?.status === 'recovery_required') return <StatusTag kind="warning">{t('updates.needsAttention')}</StatusTag>;
		}
		if (!manager.fresh || (data.lastError && !data.task?.error && (row.id === 'app' || row.id === 'frontend')))
			return t('updates.needsAttention');
		if (row.available) return <StatusTag kind="info">{t('updates.available')}</StatusTag>;
		if (!row.checked) return t('updates.notChecked');
		if (row.id === 'app' || row.id === 'frontend') {
			if (!latest) return t('updates.noBuilds');
			if (!Number.isFinite(compareVersions(latest.version, row.id === 'app' ? currentVersion : consoleVersion)))
				return t('updates.versionUnknown');
			if (row.id === 'app' && latest.commit !== data.current.commit && latest.version === currentVersion)
				return t('updates.sameVersion');
		}
		if ((row.id === 'caddy' && (!caddy?.current || !caddy.latest || !stable.test(caddy.current) || !stable.test(caddy.latest))) ||
			(row.id === 'decorations' && !Number.isFinite(order))) return t('updates.versionUnknown');
		return <StatusTag kind="success">{t('updates.currentStatus')}</StatusTag>;
	}

	function actions(row: Row) {
		const details = () => setDrawer(row.id);
		const repairing = data.task?.status === 'recovery_required' && data.task.component === row.id;
		const checkDisabled = manager.busy || !manager.fresh || data.updating || data.checking || (disabled && !repairing);
		const check = row.check;
		const runCheck = () => {
			if (check && !checkDisabled) {
				onError('');
				void manager.run({ action: check });
			}
		};
		const install = row.install && !data.pinned && !repairing;
		const items: MenuProps['items'] = [];
		if (check && install) items.push({ key: 'check', label: row.checkLabel, disabled: checkDisabled, onClick: runCheck });
		if (row.id === 'app') items.push({ key: 'builds', label: t('updates.chooseBuild'), onClick: () => setDrawer('builds') });
		if (install || check) items.push({ key: 'details', label: t('updates.details'), onClick: details });
		if (row.rollback) items.push({ key: 'rollback', danger: true, label: row.rollbackLabel, disabled: locked, onClick: row.rollback });
		return (
			<Space.Compact>
				<Button size="small" type={install ? 'primary' : 'default'}
					disabled={install ? locked : check ? checkDisabled : false}
					onClick={install ? row.install : check ? runCheck : details}>
					{install ? row.installLabel : check ? row.checkLabel : t('updates.details')}
				</Button>
				{items.length > 0 && <Dropdown menu={{ items }} trigger={['click']} placement="bottomRight">
					<Button size="small" aria-haspopup="menu" aria-label={t('updates.more', { component: row.label })}
						icon={<Icon name="ellipsis" size={16} />} />
				</Dropdown>}
			</Space.Compact>
		);
	}

	const selected = rows.find((item) => item.id === drawer);
	return (
		<>
			<TablePanel>
				<DataTable<Row> rowKey="id" pagination={false} scroll={{ x: 760 }} scrollLabel={t('updates.components')}
					dataSource={rows}
					columns={[
						{ title: t('updates.component'), key: 'component', render: (_, row) => row.label },
						{ title: t('updates.current'), key: 'current', render: (_, row) => row.current },
						{ title: t('updates.candidate'), key: 'latest', render: (_, row) => row.latest },
						{ title: t('admin.status'), key: 'status', render: (_, row) => status(row) },
						{ title: t('admin.actions'), key: 'actions', render: (_, row) => actions(row) }
					]} />
			</TablePanel>
			<AnchoredDrawer open={!!drawer} onClose={() => setDrawer(undefined)} destroyOnHidden
				size={drawer === 'builds' ? 760 : 420}
				title={selected?.label ?? t('updates.versions')}>
				{selected && <div className="page-stack">
					<span>{t('updates.current')} {selected.current}</span>
					<span>{t('updates.candidate')} {selected.latest}</span>
					{selected.checked && <span>{t('updates.lastCheck')} {timeText(selected.checked)}</span>}
					{selected.details}
				</div>}
				{drawer === 'builds' && (
					<TablePanel>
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
									render: (_, item) => build(item)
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
											disabled={locked || item.commit === data.current.commit}
											onClick={() => deploy(item)}
										>
											{t('updates.deploy')}
										</Button>
									)
								}
							]}
						/>
					</TablePanel>
				)}
			</AnchoredDrawer>
		</>
	);
}
