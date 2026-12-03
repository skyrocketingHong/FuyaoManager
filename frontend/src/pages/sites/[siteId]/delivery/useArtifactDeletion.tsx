import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Button, Dropdown, Space, type TableProps } from 'antd';
import { useConfirmDialog } from '../../../../lib/ui/confirmation';
import { useFeedback } from '../../../../lib/ui/feedback';
import Icon from '../../../../components/icons/Icon';
import StatusTag from '../../../../components/StatusTag';
import { deleteArtifacts, type ArtifactKind, type ArtifactState } from '../../../../lib/api/artifacts';
import { deploymentPending } from '../../../../lib/api/delivery';
import type { BuildTask } from '../../../../lib/api/management';
import { t, type MessageKey } from '../../../../lib/i18n/index';
import { currentAuthGeneration } from '../../../../lib/api/client';
import { apiErrorKey } from '../../../../lib/i18n/errors';
import { sessionSnapshot, subscribeSession } from '../../../../lib/session/index';

type Artifact = {
	id: string;
	status: string;
	artifactState?: ArtifactState;
	previewActive?: boolean;
	deploymentStatus?: BuildTask['deploymentStatus'];
};

export function ArtifactStatus({ state }: { state: ArtifactState | undefined }) {
	if (!state || state === 'available') return null;
	return (
		<StatusTag kind={state === 'deleting' ? 'warning' : 'neutral'}>
			{t(`artifacts.${state}`)}
		</StatusTag>
	);
}

export function useArtifactDeletion<Row extends Artifact>(
	siteId: string | undefined,
	isOwner: boolean,
	kind: ArtifactKind,
	rows: readonly Row[],
	reload: () => Promise<void>
) {
	const feedback = useFeedback();
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const allowed = Boolean(siteId && isOwner && session.user?.platformRole === 'admin');
	const generation = currentAuthGeneration();
	const scope = `${generation}:${siteId ?? ''}:${kind}:${allowed}`;
	const confirmDialog = useConfirmDialog(scope);
	const activeScope = useRef(scope);
	activeScope.current = scope;
	const busyRef = useRef<string | undefined>(undefined);
	const mounted = useRef(false);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const [selection, setSelection] = useState<{ scope: string; ids: string[] }>();
	const [deleting, setDeleting] = useState<string>();
	const [error, setError] = useState<{ scope: string; key: MessageKey }>();
	const canDeleteRecord = (row: Row) =>
		allowed &&
		!row.previewActive &&
		!deploymentPending(row) &&
		(kind === 'builds'
			? row.status === 'succeeded' || row.status === 'failed'
			: row.status === 'superseded' || row.status === 'failed');
	const records = new Map(rows.filter(canDeleteRecord).map((row) => [row.id, row]));
	const hasOutput = (id: string) => {
		const row = records.get(id);
		return row !== undefined && row.status !== 'failed' && row.artifactState !== 'deleted';
	};
	const ids = selection?.scope === scope ? selection.ids.filter((id) => records.has(id)) : [];
	const busy = deleting === scope;

	function confirm(idsToDelete: string[], deleteRecords: boolean) {
		if (
			!siteId ||
			busyRef.current === scope ||
			!idsToDelete.length ||
			!idsToDelete.every((id) => deleteRecords ? records.has(id) : hasOutput(id))
		)
			return;
		const current = () =>
			mounted.current &&
			activeScope.current === scope &&
			currentAuthGeneration() === generation;
		const consequences = deleteRecords
			? (kind === 'builds' ? 'artifacts.removeBuildRecordsBody' : 'artifacts.removeReleaseRecordsBody')
			: (kind === 'builds' ? 'artifacts.buildsConsequences' : 'artifacts.releasesConsequences');
		void confirmDialog({
			title: t(deleteRecords ? 'artifacts.confirmRecords' : 'artifacts.confirm', { count: idsToDelete.length }),
			content: t(consequences),
			okText: t(deleteRecords ? 'artifacts.deleteRecords' : 'artifacts.delete'),
			okButtonProps: { danger: true },
			cancelText: t('common.cancel'),
			onOk: async () => {
				if (!current() || busyRef.current === scope) return;
				busyRef.current = scope;
				setDeleting(scope);
				setError(undefined);
				try {
					await deleteArtifacts(siteId, kind, idsToDelete, deleteRecords);
					if (!current()) return;
					setSelection(undefined);
					feedback.success(t(deleteRecords ? 'artifacts.removedRecordsCount' : 'artifacts.deletedCount', { count: idsToDelete.length }));
				} catch (cause) {
					if (current()) setError({ scope, key: apiErrorKey(cause) ?? 'error.generic' });
				} finally {
					try {
						if (current()) await reload();
					} finally {
						if (busyRef.current === scope) busyRef.current = undefined;
						if (mounted.current) setDeleting((state) => (state === scope ? undefined : state));
					}
				}
			}
		});
	}

	const rowSelection: TableProps<Row>['rowSelection'] = allowed
		? {
				selectedRowKeys: ids,
				getCheckboxProps: (row) => ({
					disabled: busy || !canDeleteRecord(row),
					'aria-label': t('artifacts.select', { id: row.id })
				}),
				onChange: (keys) => {
					if (keys.length > 100) feedback.warning(t('artifacts.limit'));
					setSelection({ scope, ids: keys.slice(0, 100).map(String) });
				}
			}
		: undefined;

	function deletionAction(targets: string[], batch = false) {
		const size = batch ? 'middle' : 'small';
		const label = batch ? t('artifacts.deleteSelected', { count: targets.length }) : undefined;
		// Without output only the record deletion remains, named on the button.
		if (!targets.every(hasOutput)) {
			return (
				<Button danger size={size} disabled={busy} onClick={() => confirm(targets, true)}>
					{label ?? t('artifacts.deleteRecords')}
				</Button>
			);
		}
		// Split button: the main button deletes output only; the trailing
		// menu offers the record deletion.
		const retry = targets.every((id) => records.get(id)?.artifactState === 'deleting');
		return (
			<Space.Compact>
				<Button danger size={size} disabled={busy} onClick={() => confirm(targets, false)}>
					{label ?? t(retry ? 'artifacts.retry' : 'artifacts.delete')}
				</Button>
				<Dropdown
					trigger={['click']}
					placement="bottomRight"
					disabled={busy}
					menu={{
						items: [{ key: 'records', danger: true, label: t('artifacts.deleteRecords') }],
						onClick: () => confirm(targets, true)
					}}
				>
					<Button
						danger
						size={size}
						disabled={busy}
						aria-haspopup="menu"
						aria-label={t('artifacts.deleteOptions')}
						icon={<Icon name="ellipsis" size={16} />}
					/>
				</Dropdown>
			</Space.Compact>
		);
	}

	return {
		rowSelection,
		actions: ids.length > 0 && (
			<>
				<Button onClick={() => setSelection(undefined)} disabled={busy}>
					{t('artifacts.clear')}
				</Button>
				{deletionAction(ids, true)}
			</>
		),
		error: error?.scope === scope && (
			<Alert
				type="error"
				showIcon
				title={t(error.key)}
				closable={{ onClose: () => setError(undefined) }}
			/>
		),
		rowAction: (row: Row) => canDeleteRecord(row) && deletionAction([row.id])
	};
}
