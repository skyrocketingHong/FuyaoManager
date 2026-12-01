/**
 * FriendsPage: edits the site's friends document (online/offline groups)
 * as one validated whole through the shared EditableDoc state machine.
 * A save confirms only its submitted snapshot (edits made while the request
 * is in flight stay dirty), conflict sync refreshes the baseline and ETag
 * without discarding local edits, and discarding them is an explicit action.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSyncExternalStore } from 'react';
import { Alert, Button, Empty, Input, Listy, Popconfirm } from 'antd';
import { RetryButton } from '../../../components/ActionButton';
import { useFeedback } from '../../../lib/ui/feedback';
import Icon from '../../../components/icons/Icon';
import Trans from '../../../components/i18n/Trans';
import { usePageHeader } from '../../../components/PageHeader';
import PageLoading from '../../../components/PageLoading';
import { Panel } from '../../../components/Panel';
import { useContentScope } from '../../../components/ContentScopeProvider';
import { getFriends, getSite, putFriends, type Friend, type Site } from '../../../lib/api/management';
import { currentAuthGeneration, isTemporaryReadFailure } from '../../../lib/api/client';
import { EditableDoc } from '../../../lib/editing/EditableDoc';
import { useUnsavedGuard } from '../../../lib/editing/useUnsavedGuard';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { t, type MessageKey } from '../../../lib/i18n/index';
import { useReorder } from '../../../lib/ui/useReorder';
import { ReorderFeedback, ReorderHandle } from '../../../components/ReorderHandle';

type Group = 'online' | 'offline';

interface FriendsRows {
	online: Friend[];
	offline: Friend[];
}

function FriendsList({
	rows,
	editable,
	label,
	rowKeys,
	onUpdate,
	onRemove,
	onMove
}: {
	rows: Friend[];
	editable: boolean;
	label: string;
	rowKeys: WeakMap<Friend, number>;
	onUpdate: (index: number, patch: Partial<Friend>) => void;
	onRemove: (index: number) => void;
	onMove: (from: number, to: number) => void;
}) {
	const reorder = useReorder(editable, onMove);

	return (
		<>
			<div ref={reorder.listRef} className="friends-list" role="list" aria-label={label}>
				<Listy
					items={rows}
					rowKey={(row) => rowKeys.get(row)!}
					virtual={false}
					rowHoverable={false}
					classNames={{ item: 'friends-list-item' }}
					itemRender={(row, index) => {
						const name = row.name.trim() || t('friends.reorderUnnamed', { position: index + 1 });
						if (!editable) return (
							<div role="listitem" className="friends-record">
								<strong>{name}</strong>
								<span className="friends-record-url">{row.url}</span>
								{row.description && <span>{row.description}</span>}
								{row.avatar && <span className="friends-record-url">{t('friends.fieldAvatar')} {row.avatar}</span>}
							</div>
						);
						return (
							<div className="friends-row reorder-item" role="listitem">
								<div className="friends-row-drag">
									{rows.length > 1 && <ReorderHandle reorder={reorder} name={name} index={index} total={rows.length} />}
								</div>
								{([
									['name', 'friends.fieldName'],
									['url', 'config.linkUrl'],
									['description', 'friends.fieldDescription'],
									['avatar', 'friends.fieldAvatar']
								] as const).map(([field, text]) => (
									<label className="field" key={field}>
										<span className="field-label">{t(text)}</span>
										<Input
											name={field}
											inputMode={field === 'url' || field === 'avatar' ? 'url' : undefined}
											value={row[field] ?? ''}
											onChange={(event) => onUpdate(index, { [field]: event.target.value })}
										/>
									</label>
								))}
								<div className="friends-row-actions">
									<Popconfirm title={t('friends.removeConfirm')} okText={t('common.remove')} onConfirm={() => onRemove(index)}>
										<Button size="small" type="text" danger aria-label={t('common.remove')}>
											<Icon name="x" size={16} />
										</Button>
									</Popconfirm>
								</div>
							</div>
						);
					}}
				/>
			</div>
			{editable && <ReorderFeedback reorder={reorder} />}
		</>
	);
}

export default function FriendsPage() {
	const { siteId } = useParams<{ siteId: string }>();
	const scope = useContentScope();
	const target = scope.target;
	const navigate = useNavigate();
	const [site, setSite] = useState<Site | null>(null);
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const feedback = useFeedback();
	// A fresh store per site keeps data and error state from surviving a
	// switch between sites; the epoch guards late responses against that
	// same switch.
	const editor = useMemo(() => new EditableDoc<FriendsRows>(), [scope.key]);
	const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
	const dirty = editor.isDirty();
	const epoch = useRef(0);
	const rowKeys = useMemo(() => new WeakMap<Friend, number>(), [editor]);
	const nextRowKey = useRef(0);
	// Identity belongs to the editor, so editable fields and duplicate links can
	// retain their DOM nodes without adding identifiers to the saved document.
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

	function addRow(group: Group) {
		mutate(group, (rows) => [...rows, identifyRow({ name: '', url: '' })]);
	}

	function removeRow(group: Group, index: number) {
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

	const headerActions = (
		<div className="control-group">
			{state.conflict ? (
				<>
					<Button onClick={() => void syncAfterConflict()}>{t('posts.conflictAction')}</Button>
					<Button danger onClick={() => editor.discardLocal()}>
						{t('posts.discardLocal')}
					</Button>
				</>
			) : null}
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

	function groupEditor(group: Group) {
		const groupRows = rows ? rows[group] : null;
		const label = group === 'online' ? t('friends.online') : t('friends.offline');
		return (
			<Panel
				title={label}
				actions={
					editable ? (
						<Button size="small" onClick={() => addRow(group)}>
							{t('friends.add')}
						</Button>
					) : null
				}
			>
				{groupRows === null || groupRows.length === 0 ? (
					<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('friends.emptyGroup')} />
				) : (
					<FriendsList
						key={`${scope.key}:${group}`}
						rows={groupRows}
						editable={editable}
						label={label}
						rowKeys={rowKeys}
						onUpdate={(index, patch) => updateRow(group, index, patch)}
						onRemove={(index) => removeRow(group, index)}
						onMove={(from, to) => moveRow(group, from, to)}
					/>
				)}
			</Panel>
		);
	}

	return (
		<div className="page-stack page-stack--fill">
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
			{rows ? <div className="friends-groups">
				{groupEditor('online')}
				{groupEditor('offline')}
			</div> : !errorKey && <PageLoading />}
		</div>
	);
}
