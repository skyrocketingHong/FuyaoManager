import { Button, Descriptions } from 'antd';
import { version as bundledVersion } from 'fuyao-decorations/package.json';
import { ActionButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { VersionText } from 'manager-ui/indicators';
import { currentAuthGeneration } from '../../lib/api/client';
import { timeText } from '../../lib/admin/presentation';
import { t } from '../../lib/i18n/index';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import type { useUpdateManager } from '../../lib/updates/useUpdateManager';
import { compareVersions, displayVersion } from '../../lib/updates/version.mjs';

export function decorationVersion(version: string) {
	return version ? displayVersion(version) : t('updates.bundledDecorations', { version: displayVersion(bundledVersion) });
}

export default function DecorationUpdatePanel({ manager, disabled, onError }: {
	manager: ReturnType<typeof useUpdateManager>;
	disabled: boolean;
	onError: (message: string) => void;
}) {
	const confirm = useConfirmDialog(currentAuthGeneration());
	const data = manager.data;
	const pack = data?.decorations;
	const title = t('updates.decorations');
	if (!data || !pack) {
		return <Panel flush={false} title={title}><p className="subtle">{t('updates.decorationsUnmanaged')}</p></Panel>;
	}

	const recovery = data.task?.component === 'decorations' && data.task.status === 'recovery_required';
	const checkDisabled = manager.busy || !manager.fresh || data.updating || data.checking || (disabled && !recovery);
	const order = compareVersions(pack.latest, pack.current || bundledVersion);
	const installable = order > 0 || (!pack.current && order === 0);
	const switchDisabled = disabled || data.pinned;
	const reason = data.pinned ? t('updates.pinnedReason') : undefined;

	function switchPackage(action: 'update-decorations' | 'rollback-decorations') {
		if (!pack || switchDisabled) return;
		const rollback = action === 'rollback-decorations';
		const version = rollback ? pack.previous : pack.latest;
		const label = t(rollback ? 'updates.rollbackDecorations' : 'updates.updateDecorations');
		onError('');
		void confirm({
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

	return (
		<Panel flush={false} title={title} actions={
			<div className="control-group">
				<Button disabled={checkDisabled} onClick={() => {
					onError('');
					void manager.run({ action: 'check-decorations' });
				}}>{t('updates.checkDecorations')}</Button>
				{pack.canRollback && (
					<ActionButton danger disabled={switchDisabled} disabledReason={reason}
						onClick={() => switchPackage('rollback-decorations')}>{t('updates.rollbackDecorations')}</ActionButton>
				)}
				{installable && (
					<ActionButton type="primary" disabled={switchDisabled} disabledReason={reason}
						onClick={() => switchPackage('update-decorations')}>{t('updates.updateDecorations')}</ActionButton>
				)}
			</div>
		}>
			<Descriptions column={{ xs: 1, sm: 2, xl: 4 }} items={[
				{ key: 'current', label: t('updates.current'), children: <VersionText>{decorationVersion(pack.current)}</VersionText> },
				{ key: 'latest', label: t('updates.latestStable'), children: <VersionText>{pack.latest ? displayVersion(pack.latest) : t('updates.notChecked')}</VersionText> },
				{ key: 'previous', label: t('updates.previousDecorations'), children: pack.canRollback
					? <VersionText>{decorationVersion(pack.previous)}</VersionText> : t('updates.noPrevious') },
				{ key: 'checked', label: t('updates.lastCheck'), children: pack.checkedAt ? timeText(pack.checkedAt) : t('updates.notChecked') }
			]} />
		</Panel>
	);
}
