import { Button, Descriptions } from 'antd';
import ActionButton from '../../components/ActionButton';
import { Panel } from '../../components/Panel';
import VersionText from '../../components/VersionText';
import { currentAuthGeneration } from '../../lib/api/client';
import { t } from '../../lib/i18n/index';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import type { useUpdateManager } from '../../lib/updates/useUpdateManager';

const versionOrder = new Intl.Collator('en', { numeric: true });
const stableVersion = /^\d+\.\d+\.\d+$/;

export default function CaddyUpdatePanel({
	manager, disabled
}: { manager: ReturnType<typeof useUpdateManager>; disabled: boolean }) {
	const confirm = useConfirmDialog(currentAuthGeneration());
	const caddy = manager.data?.caddy;
	const newer = caddy && stableVersion.test(caddy.current) && stableVersion.test(caddy.latest)
		&& versionOrder.compare(caddy.latest, caddy.current) > 0;
	const pinned = manager.data?.pinned;
	const repairing = manager.data?.task?.component === 'caddy' && manager.data.task.status === 'recovery_required';
	const checkDisabled = manager.busy || !manager.fresh || manager.data?.updating || manager.data?.checking || (disabled && !repairing);

	return (
		<Panel title="Caddy" actions={caddy && (
			<div className="control-group">
				<Button disabled={checkDisabled} onClick={() => void manager.run({ action: 'check-caddy' })}>
					{t('updates.checkCaddy')}
				</Button>
				<ActionButton disabled={disabled || pinned || !newer}
					disabledReason={pinned ? t('updates.pinnedReason') : undefined}
					onClick={() => void confirm({
						title: t('updates.updateCaddy'),
						content: t('updates.caddyRestart', { current: caddy.current, target: caddy.latest }),
						okText: t('updates.updateCaddy'),
						cancelText: t('common.cancel'),
						okButtonProps: { danger: true },
						onOk: () => manager.run({ action: 'update-caddy', currentVersion: caddy.current, version: caddy.latest })
					})}>
					{t('updates.updateCaddy')}
				</ActionButton>
			</div>
		)}>
			{caddy ? <Descriptions column={{ xs: 1, sm: 2 }} items={[
				{ key: 'current', label: t('updates.current'), children: <VersionText>{caddy.current || t('updates.notChecked')}</VersionText> },
				{ key: 'latest', label: t('updates.latest'), children: <VersionText>{caddy.latest || t('updates.notChecked')}</VersionText> }
			]} /> : <p className="subtle">{t('updates.caddyUnmanaged')}</p>}
		</Panel>
	);
}
