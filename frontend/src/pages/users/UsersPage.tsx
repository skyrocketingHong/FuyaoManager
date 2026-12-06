import { queryChoice, queryValue, usePageQuery } from '../../lib/navigation/query';
// Table, editor lifecycle and request guards adapted from the reference UsersPage.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Empty, Input, Modal, Select, Typography, type TableRef } from 'antd';
import { useTableEditMotion, useTableRowMotion } from '../../lib/ui/useTableRowMotion';
import { discardDraftOptions, useConfirmDialog } from '../../lib/ui/confirmation';
import { useAnchoredPickerMotion } from '../../components/useAnchoredPickerMotion';
import Icon from '../../components/icons/Icon';
import { RefreshButton, RetryButton } from '../../components/ActionButton';
import DataTable from '../../components/DataTable';
import UserDrawer from './UserDrawer';
import type { DrawerMotionOrigin } from '../../components/useAnchoredDrawerMotion';
import PageLoading from '../../components/PageLoading';
import StatusTag from '../../components/StatusTag';
import { TablePanel } from '../../components/Panel';
import { usePageHeader } from '../../components/PageHeader';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';
import { currentAuthGeneration } from '../../lib/api/client';
import { loadSiteList } from '../../lib/sites/site-list';
import { sessionSnapshot, subscribeSession } from '../../lib/session/index';
import { t, type MessageKey } from '../../lib/i18n/index';
import { useAdminBatches, useAdminMutation } from '../../lib/admin/requests';
import { timeText } from '../../lib/admin/presentation';
import * as service from '../../lib/api/admin';
import { selectedTableSort, sortColumn, type TableSort } from '../../lib/table-sort';

const usersOf = (data: service.AdminUserPage) => data.users;
const userKey = (user: service.AdminUser) => user.id;

export default function UsersPage() {
	const roleMotion = useAnchoredPickerMotion();
	const statusMotion = useAnchoredPickerMotion();
	const confirmDialog = useConfirmDialog();
	useSyncExternalStore(subscribeSession, sessionSnapshot);
	const generation = currentAuthGeneration();
	const [params, setParams] = usePageQuery();
	const q = (queryValue(params, 'q') ?? '').slice(0, 128);
	const [search, setSearch] = useState(q);
	useEffect(() => setSearch(q), [q]);
	const role = queryChoice(params, 'role', ['admin', 'member', ''], '');
	const status = queryChoice(params, 'status', ['active', 'disabled', 'pending', 'deleted', ''], '');
	const pageSize = Number(queryChoice(params, 'size', ['25', '50', '100', '200'], '50'));
	const field = queryValue(params, 'sort');
	const direction = queryValue(params, 'order');
	const ordering: TableSort | undefined = field && ['username', 'displayName', 'platformRole', 'status', 'createdAt', 'lastLoginAt'].includes(field) &&
		(direction === 'asc' || direction === 'desc') ? { field, direction } : undefined;
	const filters = { q, role, status, pageSize, sort: ordering?.field, order: ordering?.direction };
	const queryString = service.queryString(filters);
	const load = useCallback(
		(page: number, signal: AbortSignal) => service.listUsers(`${queryString}&page=${page}`, signal),
		[queryString]
	);
	const tableRef = useRef<TableRef>(null);
	const captureEdit = useTableEditMotion(tableRef, `${generation}:${queryString}`);
	const query = useAdminBatches(queryString, load, usersOf, userKey, (page) => {
		if (page > 1) captureEdit();
	});
	const captureRows = useTableRowMotion(tableRef, queryString, String(generation), 'query',
		query.error ? 'failed' : query.data ? 'ready' : 'loading');
	const mutation = useAdminMutation();
	const userParam = queryValue(params, 'user');
	const selected = userParam && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(userParam) ? userParam : null;
	const approvedClose = useRef<string | null>(null);
	const drawerOrigin = useRef<{ id: string; generation: number; username: string; motion: DrawerMotionOrigin } | undefined>(undefined);
	const account = useRef(generation);
	const activeDrawer = account.current === generation ? selected : null;
	const [lastDrawer, setLastDrawer] = useState<{ id: string; generation: number } | null>(null);
	if (activeDrawer && lastDrawer?.id !== activeDrawer) {
		setLastDrawer({ id: activeDrawer, generation });
	}
	const renderedDrawer = activeDrawer ?? (lastDrawer?.generation === generation ? lastDrawer.id : null);
	const origin = drawerOrigin.current?.id === renderedDrawer && drawerOrigin.current.generation === generation
		? drawerOrigin.current
		: undefined;
	const [drawerDirty, setDrawerDirty] = useState(false);
	const [createOpen, setCreateOpen] = useState(false);
	const [profile, setProfile] = useState<service.AdminProfile>({ username: '', displayName: '' });
	const [code, setCode] = useState<{ generation: number; value: service.AccountCode; open: boolean } | null>(null);
	const form = useRef<HTMLFormElement>(null);
	const createTrigger = useRef<HTMLButtonElement>(null);
	const createDirty = createOpen && (profile.username !== '' || profile.displayName !== '');
	const validProfile =
		/^[a-z0-9][a-z0-9._-]{2,63}$/.test(profile.username) && profile.displayName.length <= 200;
	useUnsavedGuard(createDirty || drawerDirty || mutation.busy, (current, next) =>
		!!approvedClose.current && current.pathname === next.pathname &&
		queryValue(new URLSearchParams(current.search), 'user') === approvedClose.current &&
		!new URLSearchParams(next.search).has('user')
	);
	useEffect(() => {
		approvedClose.current = null;
		setDrawerDirty(false);
	}, [selected]);
	useEffect(() => {
		if (account.current === generation) return;
		account.current = generation;
		if (selected) {
			approvedClose.current = selected;
			setParams({ user: null }, true);
		}
		setDrawerDirty(false);
		drawerOrigin.current = undefined;
		setLastDrawer(null);
		setCreateOpen(false);
		setCode(null);
		setProfile({ username: '', displayName: '' });
	}, [generation, selected, setParams]);
	const changed = useCallback(() => {
		query.reload();
		void loadSiteList(true);
	}, [query.reload]);
	const showCode = (value: service.AccountCode, open = true) =>
		setCode({ generation: currentAuthGeneration(), value, open });
	const closeCode = () => setCode((current) => current && { ...current, open: false });
	const createClosed = () => {
		setProfile({ username: '', displayName: '' });
		setCode((current) => current?.generation === currentAuthGeneration() ? { ...current, open: true } : null);
	};
	const closeDrawer = (discard = false) => {
		if (mutation.busy && !discard) return;
		if (discard) approvedClose.current = selected;
		setParams({ user: null }, true);
	};
	const closeCreate = () => {
		if (mutation.busy) return;
		const close = () => {
			setCreateOpen(false);
			mutation.clearError();
		};
		if (createDirty)
			void confirmDialog(discardDraftOptions()).then((confirmed) => {
				if (confirmed) close();
			});
		else close();
	};
	function updateFilters(
		changes: Partial<Record<'q' | 'role' | 'status' | 'sort' | 'order', string | undefined>>,
		event?: Event
	) {
		const next = { ...filters, ...changes };
		captureRows(service.queryString({ ...next, q: next.q?.slice(0, 128) }), event);
		setParams(changes);
	}

	const content = (
		<div className="control-group">
			<Input.Search
				aria-label={t('admin.search')}
				placeholder={t('admin.search')}
				maxLength={128}
				allowClear
				value={search}
				onChange={(event) => setSearch(event.target.value)}
				onSearch={(value, event) => updateFilters({ q: value }, event?.nativeEvent)}
				className="admin-search"
			/>
			<Select
				{...roleMotion}
				className="admin-filter"
				aria-label={t('admin.platformRole')}
				placeholder={t('admin.allRoles')}
				allowClear
				value={role || undefined}
				onChange={(value) => updateFilters({ role: value })}
				options={[
					{ value: 'admin', label: t('admin.role.admin') },
					{ value: 'member', label: t('admin.role.member') }
				]}
			/>
			<Select
				{...statusMotion}
				className="admin-filter"
				aria-label={t('admin.status')}
				placeholder={t('admin.statusPlaceholder')}
				allowClear
				value={status || undefined}
				onChange={(value) => updateFilters({ status: value })}
				options={(['active', 'disabled', 'pending', 'deleted'] as const).map((value) => ({
					value,
					label: t(`admin.status.${value}`)
				}))}
			/>
		</div>
	);
	const actions = (
		<div className="control-group">
			<RefreshButton onClick={query.reload} loading={query.loading} disabled={mutation.busy} />
			<Button
				ref={createTrigger}
				type="primary"
				icon={<Icon name="userPlus" size={16} />}
				disabled={mutation.busy}
				onClick={() => {
					mutation.clearError();
					setCreateOpen(true);
				}}
			>
				{t('admin.create')}
			</Button>
		</div>
	);
	const inHeader = usePageHeader({ content, actions });
	const visibleCode = code?.generation === generation ? code : null;
	const hasFilters = Boolean(q || role || status);
	const clearFilters = () => {
		setSearch('');
		updateFilters({ q: undefined, role: undefined, status: undefined });
	};
	return (
		<div className="page-stack page-stack--fill">
			{!inHeader && (
				<div className="table-panel-header">
					{content}
					{actions}
				</div>
			)}
			{query.error && (
				<Alert
					type="error"
					showIcon
					title={t(query.error)}
					description={query.data && t('common.staleData')}
					action={<RetryButton onClick={query.retry} />}
				/>
			)}
			{mutation.error && !selected && !createOpen && (
				<Alert type="error" showIcon title={t(mutation.error)} />
			)}
			{query.loading && !query.data ? (
				<PageLoading label={t('common.loading')} />
			) : (
				query.data && (
					<TablePanel
						className="fill-height"
						tags={<span className="text-caption subtle" role="status">{t('admin.loadedAccounts', { loaded: query.rows.length, count: query.data.total })}</span>}
					>
						<DataTable<service.AdminUser>
							className="users-table"
							tableRef={tableRef}
							scrollLabel={t('nav.users')}
							manualSorting
							scroll={{ x: 'max-content' }}
							styles={{ content: { overflowY: 'auto' } }}
							rowKey="id"
							dataSource={query.rows}
							onChange={(_, __, sorter, extra) => {
								if (extra.action === 'sort') {
									const next = selectedTableSort(sorter);
									updateFilters({ sort: next?.field, order: next?.direction });
								}
							}}
							locale={{
								emptyText: (
									<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('admin.noUsers')}>
										{hasFilters && <Button onClick={clearFilters}>{t('common.clearFilters')}</Button>}
									</Empty>
								)
							}}
							pagination={false}
							loadMore={{
								active: query.hasMore && !query.error,
								loading: query.loading || query.loadingMore,
								onLoad: query.loadMore,
								scrollLabel: t('nav.users')
							}}
							columns={[
								{
									title: t('admin.username'), rowScope: 'row', dataIndex: 'username',
									...sortColumn('username', ordering),
									render: (name: string) => <span data-user-drawer-title>{name}</span>
								},
								{ title: t('admin.displayName'), dataIndex: 'displayName', ...sortColumn('displayName', ordering) },
								{
									title: t('admin.platformRole'),
									...sortColumn('platformRole', ordering),
									dataIndex: 'platformRole',
									render: (value: service.AdminUser['platformRole']) => (
										<StatusTag kind={value === 'admin' ? 'info' : 'neutral'}>
											{t(`admin.role.${value}`)}
										</StatusTag>
									)
								},
								{
									title: t('admin.status'),
									...sortColumn('status', ordering),
									dataIndex: 'status',
									render: (value: service.AdminUser['status']) => (
										<StatusTag kind={value === 'active' ? 'success' : 'neutral'}>
											{t(`admin.status.${value}` as MessageKey)}
										</StatusTag>
									)
								},
								{ title: t('admin.createdAt'), dataIndex: 'createdAt', render: timeText, ...sortColumn('createdAt', ordering) },
								{
									title: t('admin.actions'),
									render: (_, user) => {
										const detailParams = new URLSearchParams(params);
										detailParams.set('user', user.id);
										return (
											<Link
												to={{ search: `?${detailParams}` }}
												aria-label={t('admin.manageUser', { username: user.username })}
												aria-disabled={mutation.busy || undefined}
												onClick={(event) => {
													if (mutation.busy) {
														event.preventDefault();
														return;
													}
													mutation.clearError();
													if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
														event.ctrlKey || event.shiftKey || event.altKey) return;
													const element = event.currentTarget;
													const surface = element.closest('tr') ?? undefined;
													const pointer = 'pointerType' in event.nativeEvent ? event.nativeEvent.pointerType : undefined;
													drawerOrigin.current = {
														id: user.id,
														generation,
														username: user.username,
														motion: {
															element,
															surface,
															title: surface?.querySelector<HTMLElement>('[data-user-drawer-title]') ?? undefined,
															input: event.detail === 0 ? 'keyboard' : pointer && pointer !== 'mouse' ? 'touch' : 'mouse'
														}
													};
												}}
												preventScrollReset
											>
												{t('admin.manage')}
											</Link>
										);
									}
								}
							]}
						/>
					</TablePanel>
				)
			)}
			<Modal
				title={t('admin.create')}
				open={createOpen}
				destroyOnHidden
				confirmLoading={mutation.busy}
				okText={t('admin.create')}
				cancelText={t('admin.cancel')}
				okButtonProps={{ disabled: !validProfile }}
				onOk={() => form.current?.requestSubmit()}
				onCancel={closeCreate}
				afterClose={createClosed}
				cancelButtonProps={{ disabled: mutation.busy }}
				closable={!mutation.busy}
				keyboard={!mutation.busy}
				mask={{ closable: !mutation.busy }}
			>
				{mutation.error && <Alert type="error" showIcon title={t(mutation.error)} />}
				<form
					ref={form}
					className="admin-create-form"
					onSubmit={(event) => {
						event.preventDefault();
						if (!validProfile || mutation.busy) return;
						void mutation.run(
							() => service.createUser(profile),
							(value) => {
								setCreateOpen(false);
								showCode(value, false);
								changed();
							}
						);
					}}
				>
					<div className="field">
						<label className="field-label" htmlFor="admin-create-username">{t('admin.username')}</label>
						<Input
							id="admin-create-username"
							autoComplete="off"
							required
							pattern={String.raw`[a-z0-9][a-z0-9._\-]{2,63}`}
							minLength={3}
							maxLength={64}
							aria-describedby="admin-create-username-hint"
							autoFocus
							value={profile.username}
							disabled={mutation.busy}
							onChange={(event) =>
								setProfile((value) => ({ ...value, username: event.target.value }))
							}
						/>
						<span id="admin-create-username-hint" className="text-caption subtle">{t('admin.usernameRequirements')}</span>
					</div>
					<label className="field">
						<span className="field-label">{t('admin.displayName')}</span>
						<Input
							maxLength={200}
							value={profile.displayName}
							disabled={mutation.busy}
							onChange={(event) =>
								setProfile((value) => ({ ...value, displayName: event.target.value }))
							}
						/>
					</label>
				</form>
			</Modal>
			{renderedDrawer && (
				<UserDrawer
					key={renderedDrawer}
					id={renderedDrawer}
					origin={origin}
					open={activeDrawer === renderedDrawer}
					mutation={mutation}
					onClose={closeDrawer}
					onClosed={() => {
						setLastDrawer((current) => current?.id === renderedDrawer ? null : current);
						if (drawerOrigin.current === origin) drawerOrigin.current = undefined;
						queueMicrotask(() => {
							if (generation === currentAuthGeneration() && document.activeElement === document.body) {
								const rowTrigger = origin?.motion.element;
								(rowTrigger?.isConnected ? rowTrigger : createTrigger.current)?.focus({ preventScroll: true });
							}
						});
					}}
					onChanged={changed}
					onCode={showCode}
					onDirtyChange={setDrawerDirty}
				/>
			)}
			{visibleCode && (
				<Modal
					title={t('admin.code')}
					open={visibleCode.open}
					destroyOnHidden
					onCancel={closeCode}
					afterClose={() => setCode((current) => current?.open ? current : null)}
					footer={
						<Button type="primary" onClick={closeCode}>
							{t('admin.close')}
						</Button>
					}
				>
					{visibleCode.open && (
						<div className="admin-code-content">
							<strong>{visibleCode.value.user.username}</strong>
							<Typography.Paragraph className="admin-code" copyable={{ text: visibleCode.value.code }}>
								{visibleCode.value.code}
							</Typography.Paragraph>
							<p>
								{t('admin.codeExpires')} {timeText(visibleCode.value.expiresAt)}
							</p>
							<Alert type="info" showIcon title={t('admin.codeHint')} />
						</div>
					)}
				</Modal>
			)}
		</div>
	);
}
