import { useCallback, useState } from 'react';
import { Alert, Button, Empty, Typography } from 'antd';
import { api, currentAuthGeneration } from '../../lib/api/client';
import type { components } from '../../lib/api/schema';
import { useAdminMutation, useAdminQuery } from '../../lib/admin/requests';
import { bytes, timeText } from '../../lib/admin/presentation';
import { t } from '../../lib/i18n';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import { RefreshButton, RetryButton } from '../../components/ActionButton';
import { InlineMeta, MetaStack } from '../../components/Metadata';
import { TableText } from '../../components/TableText';
import { TablePanel } from '../../components/Panel';
import { usePageHeader } from '../../components/PageHeader';
import PageLoading from '../../components/PageLoading';
import DataTable from '../../components/DataTable';
import StatusTag from '../../components/StatusTag';

type Inventory = components['schemas']['StorageInventory'];
type Item = Inventory['items'][number];

function Receipt({ value }: { value: NonNullable<Inventory['last']> }) {
	const done =
		value.completedAt && value.removed.length + value.failed.length === value.selected.length;
	return (
		<Alert
			type={!done || value.failed.length ? 'warning' : 'success'}
			showIcon
			title={
				done
					? t('storage.result', {
							removed: value.removed.length,
							failed: value.failed.length,
							count: value.selected.length
						})
					: t('storage.pending')
			}
			description={
				<details>
					<summary>
						{t('storage.receipt')} {timeText(value.completedAt ?? value.startedAt)}
					</summary>
					<ul className="storage-list">
						{value.selected.map((id) => (
							<li key={id}>
								{t(
									value.removed.includes(id)
										? 'storage.deleted'
										: value.failed.includes(id)
											? 'storage.failed'
											: 'storage.unknown'
								)}{' '}
								<code>{id}</code>
							</li>
						))}
					</ul>
				</details>
			}
		/>
	);
}

export default function StoragePage({ kind }: { kind: 'images' | 'releases' }) {
	const endpoint = '/api/v1/admin/server/storage/' + kind;
	const load = useCallback(
		(signal: AbortSignal) => api<Inventory>('GET', endpoint, { signal }),
		[endpoint]
	);
	const query = useAdminQuery(load);
	const mutation = useAdminMutation();
	const confirm = useConfirmDialog(currentAuthGeneration());
	const [ids, setIds] = useState<string[]>([]);
	const view = query.data?.data;
	const etag = query.data?.etag;
	const selected = view?.items.filter((item) => !item.protected && ids.includes(item.id)) ?? [];
	const busy = query.loading || mutation.busy;
	const disabled = busy || !!mutation.error || !etag || !view?.enabled;
	const total = selected.reduce((sum, item) => sum + item.bytes, 0);
	const caption = t('storage.selected', { count: selected.length, size: bytes(total) });
	function refresh() {
		setIds([]);
		mutation.clearError();
		query.reload();
	}
	async function remove() {
		if (disabled || !etag || !selected.length || selected.length > 50) return;
		const submitted = selected.map((item) => item.id);
		const confirmed = await confirm({
			title: t('storage.confirm', { count: selected.length }),
			content: (
				<>
					<p>{t('storage.warning')}</p>
					<strong>{caption}</strong>
					<ul className="storage-list">
						{selected.map((item) => (
							<li key={item.id}>
								<MetaStack
									primary={item.label || t('storage.unknownName')}
									secondary={<code>{item.id}</code>}
								/>
							</li>
						))}
					</ul>
				</>
			),
			okText: t('storage.remove'),
			cancelText: t('common.cancel'),
			okButtonProps: { danger: true }
		});
		if (!confirmed) return;
		await mutation.run(async () => {
			const response = await api<Inventory>('POST', endpoint, { etag, body: { ids: submitted } });
			const receipt = response.data.last;
			if (
				!receipt?.completedAt ||
				!response.etag ||
				response.etag === etag ||
				receipt.selected.length !== submitted.length ||
				!submitted.every((id, index) => receipt.selected[index] === id)
			)
				throw new Error('Unverified storage receipt');
		}, refresh);
	}
	const actions = (
		<div className="control-group">
			<RefreshButton disabled={busy} onClick={refresh} />
			{selected.length > 0 && (
				<Button
					type="primary"
					danger
					disabled={disabled || selected.length > 50}
					loading={mutation.busy}
					onClick={() => void remove()}
				>
					{t('storage.remove')}
				</Button>
			)}
		</div>
	);
	const content = selected.length ? <span role="status">{caption}</span> : undefined;
	const header = usePageHeader({ actions, content });
	const title = t(`storage.${kind}`);
	if (query.error)
		return (
			<Alert
				type="error"
				showIcon
				title={t(query.error)}
				action={<RetryButton onClick={refresh} />}
			/>
		);
	if (!view) return <PageLoading />;
	if (!view.enabled) return <Empty description={t('storage.off')} />;
	const eligible = view.items.filter((item) => !item.protected);
	const stats = (
		<InlineMeta
			className="subtle"
			items={[
				t('storage.eligible', {
					count: eligible.length,
					size: bytes(eligible.reduce((sum, item) => sum + item.bytes, 0))
				}),
				view.backupBytes != null && t('storage.backups', { size: bytes(view.backupBytes) })
			]}
		/>
	);
	return (
		<div className="page-stack">
			{!header && (
				<div className="table-panel-header">
					{content}
					{actions}
				</div>
			)}
			{view.last && <Receipt value={view.last} />}
			{mutation.error && (
				<Alert
					type="error"
					showIcon
					title={t(mutation.error)}
					action={<RefreshButton onClick={refresh} />}
				/>
			)}
			{selected.length > 50 && <Alert type="warning" showIcon title={t('storage.tooMany')} />}
			<span className="subtle">{t(`storage.scope.${kind}`)}</span>
			<TablePanel title={title} tags={stats}>
				<DataTable<Item>
					rowKey="id"
					dataSource={view.items}
					scrollLabel={title}
					scroll={{ x: 820 }}
					pagination={false}
					rowSelection={{
						selectedRowKeys: ids,
						onChange: (keys) => setIds(keys.map(String)),
						getCheckboxProps: (row) => ({
							disabled: disabled || !!row.protected,
							'aria-label': row.label || row.id
						})
					}}
					columns={[
						{
							title: t('storage.item'),
							dataIndex: 'label',
							render: (_, item) => (
								<MetaStack
									primary={<TableText>{item.label || t('storage.unknownName')}</TableText>}
									secondary={
										<Typography.Text code copyable={{ text: item.id }}>
											{item.id}
										</Typography.Text>
									}
								/>
							)
						},
						{
							title: t('storage.size'),
							dataIndex: 'bytes',
							width: 120,
							render: (value: number, row) =>
								!row.label && kind === 'releases' ? '—' : bytes(value)
						},
						{
							title: t('storage.created'),
							dataIndex: 'createdAt',
							width: 190,
							defaultSortOrder: 'ascend',
							render: (date) => (date ? timeText(date) : '—')
						},
						{
							title: t('storage.protection'),
							dataIndex: 'protected',
							width: 200,
							render: (_, item) => (
								<StatusTag kind={item.protected ? 'neutral' : 'info'}>
									{item.protected
										? t(`storage.protected.${item.protected}`)
										: t('storage.available')}
								</StatusTag>
							)
						}
					]}
				/>
			</TablePanel>
		</div>
	);
}
