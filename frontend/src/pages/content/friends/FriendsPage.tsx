/**
 * FriendsPage: edits the site's friends document (online/offline groups)
 * as one validated whole through the shared EditableDoc state machine.
 * A save confirms only its submitted snapshot (edits made while the request
 * is in flight stay dirty), conflict sync refreshes the baseline and ETag
 * without discarding local edits, and discarding them is an explicit action.
 * Both groups live in one tree table: a group row summarizes its entries,
 * friend rows edit in place under shared column headings, and dragging
 * reorders within the row's own group only.
 */
import ContentImpactAction from '../ContentImpactAction';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type HTMLAttributes, type Key, type RefObject } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Input, Popconfirm, type TableProps, type TableRef } from 'antd';
import AnchoredMenu from '../../../components/AnchoredMenu';
import { RetryButton } from '../../../components/ActionButton';
import { useFeedback } from '../../../lib/ui/feedback';
import Icon from '../../../components/icons/Icon';
import Trans from '../../../components/i18n/Trans';
import { usePageHeader } from '../../../components/PageHeader';
import PageLoading from '../../../components/PageLoading';
import { TablePanel } from '../../../components/Panel';
import DataTable from '../../../components/DataTable';
import { ReorderFeedback, ReorderHandle } from '../../../components/ReorderHandle';
import { useContentScope } from '../../../components/ContentScopeProvider';
import { getFriends, getSite, putFriends, type Friend, type Site } from '../../../lib/api/management';
import { currentAuthGeneration, isTemporaryReadFailure } from '../../../lib/api/client';
import { EditableDoc } from '../../../lib/editing/EditableDoc';
import { useUnsavedGuard } from '../../../lib/editing/useUnsavedGuard';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { t, type MessageKey } from '../../../lib/i18n/index';
import { useTableEditMotion } from '../../../lib/ui/useTableRowMotion';
import { useReorder } from '../../../lib/ui/useReorder';

type Group = 'online' | 'offline';
type FriendField = 'name' | 'url' | 'description' | 'avatar';

interface FriendsRows {
	online: Friend[];
	offline: Friend[];
}

type FriendRow = { kind: 'friend'; group: Group; value: Friend; index: number };
type GroupRow = { kind: 'group'; group: Group; children: FriendRow[] };
type FriendNode = GroupRow | FriendRow;

const groups: readonly Group[] = ['online', 'offline'];
const groupRowKey = (group: Group) => `group:${group}`;

const fields = [
	['name', 'friends.fieldName'],
	['url', 'config.linkUrl'],
	['description', 'friends.fieldDescription'],
	['avatar', 'friends.fieldAvatar']
] as const satisfies readonly (readonly [FriendField, MessageKey])[];

function groupLabel(group: Group) {
	return t(group === 'online' ? 'friends.online' : 'friends.offline');
}

function toTree(rows: FriendsRows): GroupRow[] {
	return groups.map((group) => ({
		kind: 'group',
		group,
		children: rows[group].map((value, index): FriendRow => ({ kind: 'friend', group, value, index }))
	}));
}

function FriendsTable({
	tableRef,
	rows,
	editable,
	busy,
	rowKeys,
	expandedKeys,
	onExpandedKeysChange,
	onUpdate,
	onRemove,
	onMove
}: {
	tableRef: RefObject<TableRef | null>;
	rows: FriendsRows;
	editable: boolean;
	busy: boolean;
	rowKeys: WeakMap<Friend, number>;
	expandedKeys: Key[];
	onExpandedKeysChange: (keys: Key[]) => void;
	onUpdate: (group: Group, index: number, patch: Partial<Friend>) => void;
	onRemove: (group: Group, index: number) => void;
	onMove: (group: Group, from: number, to: number) => void;
}) {
	const reorder = useReorder(editable && !busy, (from, to, group) => onMove(group as Group, from, to));
	const tree = useMemo(() => toTree(rows), [rows]);
	const nodeKey = (node: FriendNode) =>
		node.kind === 'group' ? groupRowKey(node.group) : `friend:${node.value.uuid ?? rowKeys.get(node.value)!}`;
	const nodeName = (node: FriendRow) =>
		node.value.name.trim() || t('friends.reorderUnnamed', { position: node.index + 1 });
	// Only data columns follow the leading handle; a group row spans them all.
	const spanned = fields.length + (editable ? 1 : 0);

	function cell(node: FriendRow, field: FriendField, label: MessageKey) {
		const value = node.value[field] ?? '';
		if (!editable) {
			if (!value) return <span className="cell-empty">—</span>;
			return field === 'name' ? <strong>{value}</strong> : <span className="cell-text">{value}</span>;
		}
		return (
			<Input
				variant="borderless"
				aria-label={t(label)}
				name={field}
				inputMode={field === 'url' || field === 'avatar' ? 'url' : undefined}
				value={value}
				onChange={(event) => onUpdate(node.group, node.index, { [field]: event.target.value })}
			/>
		);
	}

	function groupCell(node: GroupRow) {
		return (
			<span className="friends-group">
				<strong>{groupLabel(node.group)}</strong>
				<span className="friends-group-count">
					{node.children.length ? t('friends.groupCount', { count: node.children.length }) : t('friends.emptyGroup')}
				</span>
			</span>
		);
	}

	const columns: NonNullable<TableProps<FriendNode>['columns']> = [
		...(editable
			? [{
					key: 'reorder',
					title: <span className="sr-only">{t('reorder.column')}</span>,
					width: 64,
					align: 'center' as const,
					fixed: 'start' as const,
					className: 'friends-handle-cell',
					render: (_: unknown, node: FriendNode) =>
						node.kind === 'friend' && rows[node.group].length > 1 && (
							<ReorderHandle
								reorder={reorder}
								name={nodeName(node)}
								index={node.index}
								total={rows[node.group].length}
							/>
						)
				}]
			: []),
		...fields.map(([field, label]) => ({
			key: field,
			title: t(label),
			className: field === 'description' ? 'friends-description-cell' : undefined,
			render: (_: unknown, node: FriendNode) => {
				if (node.kind === 'group') return field === 'name' ? groupCell(node) : null;
				return cell(node, field, label);
			},
			onCell: (node: FriendNode) => (node.kind === 'group' ? { colSpan: field === 'name' ? spanned : 0 } : {})
		})),
		...(editable
			? [{
					key: 'actions',
					title: t('admin.actions'),
					width: 72,
					align: 'end' as const,
					className: 'friends-actions-cell',
					onCell: (node: FriendNode) => (node.kind === 'group' ? { colSpan: 0 } : {}),
					render: (_: unknown, node: FriendNode) =>
						node.kind === 'friend' && (
							<Popconfirm
								title={t('friends.removeConfirm')}
								okText={t('common.remove')}
								onConfirm={() => onRemove(node.group, node.index)}
							>
								<Button
									size="small"
									type="text"
									danger
									aria-label={t('friends.removeEntry', { name: nodeName(node) })}
									icon={<Icon name="x" size={16} />}
								/>
							</Popconfirm>
						)
				}]
			: [])
	];

	return (
		<TablePanel className="friends-table" contentRef={reorder.listRef}>
			<DataTable<FriendNode>
				tableRef={tableRef}
				scrollLabel={t('nav.friends')}
				rowKey={nodeKey}
				dataSource={tree}
				columns={columns}
				scroll={{ x: 640 }}
				pagination={false}
				expandable={{
					expandedRowKeys: expandedKeys,
					onExpandedRowsChange: (keys) => onExpandedKeysChange([...keys]),
					indentSize: 18
				}}
				rowClassName={(node) => (node.kind === 'friend' ? 'reorder-item' : 'friends-group-row')}
				onRow={(node) => ({ 'data-reorder-group': node.group } as unknown as HTMLAttributes<HTMLElement>)}
			/>
			<ReorderFeedback reorder={reorder} />
		</TablePanel>
	);
}

export default function FriendsPage() {
	const { siteId } = useParams<{ siteId: string }>();
	const scope = useContentScope();
	const target = scope.target;
	const navigate = useNavigate();
	const [site, setSite] = useState<Site | null>(null);
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const [expandedKeys, setExpandedKeys] = useState<Key[]>(groups.map(groupRowKey));
	const feedback = useFeedback();
	const tableRef = useRef<TableRef>(null);
	const captureEdit = useTableEditMotion(tableRef, scope.key);
	// A fresh store per site keeps data and error state from surviving a
	// switch between sites; the epoch guards late responses against that
	// same switch.
	const editor = useMemo(() => new EditableDoc<FriendsRows>(), [scope.key]);
	const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
	const dirty = editor.isDirty();
	const epoch = useRef(0);
	const rowKeys = useMemo(() => new WeakMap<Friend, number>(), [editor]);
	const nextRowKey = useRef(0);
	// New rows keep a local DOM key until their first save assigns a UUID.
	const identifyRow = useCallback(
		(row: Friend, previous?: Friend) => {
			rowKeys.set(row, (previous && rowKeys.get(previous)) ?? ++nextRowKey.current);
			return row;
		},
		[rowKeys]
	);
	const identifyRows = useCallback(
		(friends: Partial<FriendsRows>, previous?: FriendsRows): FriendsRows => ({
			online: (friends.online ?? []).map((row, index) =>
				identifyRow({ ...row }, previous?.online[index])
			),
			offline: (friends.offline ?? []).map((row, index) =>
				identifyRow({ ...row }, previous?.offline[index])
			)
		}),
		[identifyRow]
	);

	const load = useCallback(async () => {
		if (!target || editor.getSnapshot().saving) return;
		const my = ++epoch.current;
		setErrorKey(null);
		editor.markLoading();
		try {
			const { friends, digest } = await getFriends(target);
			if (my !== epoch.current) return;
			editor.load(identifyRows(friends, editor.getSnapshot().baseline ?? undefined), digest, true);
			setErrorKey(null);
		} catch (err) {
			if (my !== epoch.current) return;
			editor.rejectLoad(isTemporaryReadFailure(err));
			const key = apiErrorKey(err);
			if (key === 'error.unauthenticated') {
				navigate('/login');
				return;
			}
			setErrorKey(key ?? 'error.generic');
		}
	}, [target, navigate, editor, identifyRows]);

	useEffect(() => {
		if (!target) return;
		epoch.current++;
		setSite(null);
		let cancelled = false;
		if (siteId && scope.canEdit === undefined)
			getSite(siteId)
				.then((s) => {
					if (!cancelled) setSite(s);
				})
				.catch(() => {});
		void load();
		return () => {
			epoch.current++;
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [scope.key]);

	function mutate(group: Group, updater: (rows: Friend[]) => Friend[]) {
		editor.mutate((current) => ({
			...current,
			[group]: updater(current[group] ?? [])
		}));
	}

	function updateRow(group: Group, index: number, patch: Partial<Friend>) {
		mutate(group, (rows) =>
			rows.map((row, i) => (i === index ? identifyRow({ ...row, ...patch }, row) : row))
		);
	}

	// A new entry lands in the chosen group and that group opens, so the
	// blank row is never added out of sight.
	function addRow(group: Group) {
		captureEdit();
		mutate(group, (rows) => [...rows, identifyRow({ name: '', url: '' })]);
		setExpandedKeys((keys) => (keys.includes(groupRowKey(group)) ? keys : [...keys, groupRowKey(group)]));
	}

	function removeRow(group: Group, index: number) {
		captureEdit();
		mutate(group, (rows) => rows.filter((_, i) => i !== index));
	}

	function moveRow(group: Group, from: number, to: number) {
		mutate(group, (rows) => {
			if (from === to || !rows[from] || !rows[to]) return rows;
			const next = [...rows];
			next.splice(to, 0, ...next.splice(from, 1));
			return next;
		});
	}

	async function handleSave() {
		const { loading, saving } = editor.getSnapshot();
		if (!target || loading || saving) return;
		const request = epoch.current;
		const generation = currentAuthGeneration();
		const current = () => request === epoch.current && generation === currentAuthGeneration();
		const snapshot = editor.beginSave();
		if (snapshot === null) return;
		try {
			const saved = await putFriends(target, snapshot, state.etag);
			if (!current()) return;
			editor.resolveSave(identifyRows(saved.friends, snapshot), saved.digest);
			feedback.success(t('friends.saved'));
		} catch (err) {
			if (!current()) return;
			if (apiErrorKey(err) === 'error.conflict') {
				editor.rejectSave(true);
			} else {
				editor.rejectSave(false);
				const key = apiErrorKey(err);
				if (key !== null) feedback.warning(t(key));
			}
		}
	}

	// Conflict sync adopts the server version as the new baseline and ETag
	// while keeping the local draft: unsaved edits are never dropped here.
	async function syncAfterConflict() {
		if (!target) return;
		const my = epoch.current;
		try {
			const { friends, digest } = await getFriends(target);
			if (my !== epoch.current) return;
			editor.syncAfterConflict(identifyRows(friends), digest);
			feedback.info(t('friends.conflictSynced'));
		} catch (err) {
			const key = apiErrorKey(err);
			if (key !== null) feedback.warning(t(key));
		}
	}

	const editable =
		scope.canEdit ?? (site !== null && (site.role === 'owner' || site.role === 'editor'));
	useUnsavedGuard(dirty);
	const rows: FriendsRows | null = state.draft ?? state.baseline;

	const addEntry = editable ? (
		<AnchoredMenu
			menu={{
				items: groups.map((group) => ({ key: group, label: groupLabel(group) })),
				onClick: ({ key }) => addRow(key as Group)
			}}
			button={{ icon: <Icon name="plus" size={16} />, iconPosition: 'start' }}
		>
			{t('friends.add')}
			<Icon name="chevronRight" size={14} className="dropdown-caret" />
		</AnchoredMenu>
	) : null;
	const headerActions = (
		<div className="control-group">
			<ContentImpactAction target={target} resource="friends" pendingChanges={dirty || state.saving || state.conflict} />
			{state.conflict ? (
				<>
					<Button onClick={() => void syncAfterConflict()}>{t('posts.conflictAction')}</Button>
					<Button danger onClick={() => editor.discardLocal()}>
						{t('posts.discardLocal')}
					</Button>
				</>
			) : null}
			{addEntry}
			<Button
				type="primary"
				loading={state.saving}
				disabled={!editable || !dirty}
				onClick={() => void handleSave()}
			>
				<Trans text={t('common.save')} />
			</Button>
		</div>
	);
	const headerActive = usePageHeader({ actions: headerActions });

	return (
		<div className="page-stack">
			{!headerActive ? (
				<div style={{ display: 'flex', justifyContent: 'flex-end' }}>{headerActions}</div>
			) : null}
			{state.conflict ? (
				<Alert
					type="warning"
					showIcon
					title={t('posts.conflictTitle')}
					description={t('posts.conflictBody')}
					style={{ marginBottom: 12 }}
				/>
			) : null}
			{errorKey !== null ? (
				<Alert type="error" showIcon title={t(errorKey)} description={rows && t('common.staleData')}
					action={<RetryButton onClick={load} disabled={state.saving} />} />
			) : null}
			{rows ? (
				<FriendsTable
					tableRef={tableRef}
					rows={rows}
					editable={editable}
					busy={state.saving}
					rowKeys={rowKeys}
					expandedKeys={expandedKeys}
					onExpandedKeysChange={setExpandedKeys}
					onUpdate={updateRow}
					onRemove={removeRow}
					onMove={moveRow}
				/>
			) : !errorKey && <PageLoading />}
		</div>
	);
}
