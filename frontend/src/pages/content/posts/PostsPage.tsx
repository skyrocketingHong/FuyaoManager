import ContentImpactAction from '../ContentImpactAction';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Input, Typography, type TableRef } from 'antd';
import { useFeedback } from '../../../lib/ui/feedback';
import { timeText } from '../../../lib/admin/presentation';
import { RetryButton } from 'manager-ui/buttons';
import { TablePanel } from 'manager-ui/cards';
import { StatusTag } from 'manager-ui/indicators';
import { DataTable, tableScrollContent, useTableEditMotion, useTableRowMotion } from 'manager-ui/tables';
import { useConfirmDialog } from '../../../lib/ui/confirmation';
import Trans from '../../../components/i18n/Trans';
import { useContentScope } from '../../../components/ContentScopeProvider';
import { useAdminBatches, useAdminQuery } from '../../../lib/admin/requests';
import { currentAuthGeneration } from '../../../lib/api/client';
import { isVisiblePageTransitionTarget, usePageTransitionOrigin, useSharedPageTitle } from '../../../lib/navigation/pageTransition';
import { queryChoice, queryValue, usePageQuery } from '../../../lib/navigation/query';
import { usePostWorkspaceHeader } from './PostWorkspaceTabs';
import PostSearchEmpty from './PostSearchEmpty';
import {
	deletePost,
	getPost,
	getPostTaxonomy,
	getSite,
	listPosts,
	type Post,
	type PostList,
	type PostListSort
} from '../../../lib/api/management';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { t } from '../../../lib/i18n/index';
import { selectedTableSort, sortColumn } from '../../../lib/table-sort';

import { postRouteKey } from './postRoute';
import { preparePostTitleTransition } from './postTitleTransition';

const postsOf = (result: PostList) => result.posts;
const postKey = (post: Post) => post.path;

function PostListTitle({ post, basePath }: { post: Post; basePath: string }) {
	const editorPath = `${basePath}/${encodeURIComponent(postRouteKey(post))}/edit`;
	const titleRef = useSharedPageTitle(basePath, editorPath);
	return <div ref={titleRef}>{post.title}</div>;
}

export default function PostsPage() {
	const scope = useContentScope();
	return <PostListWorkspace key={scope.key} scope={scope} />;
}

function PostListWorkspace({ scope }: { scope: ReturnType<typeof useContentScope> }) {
	const { siteId } = useParams<{ siteId: string }>();
	const target = scope.target;
	const navigate = useNavigate();
	const basePath = siteId ? `/sites/${encodeURIComponent(siteId)}/posts` : '/content/posts';
	const transitionOrigin = usePageTransitionOrigin(basePath);
	const [returnPath] = useState(() => transitionOrigin?.startsWith(`${basePath}/`) &&
		transitionOrigin.endsWith('/edit') ? transitionOrigin : undefined);
	const returnButton = useRef<HTMLButtonElement | HTMLAnchorElement>(null);
	// Rows arrive in fixed batches of 20 and keep loading as the list is scrolled.
	const pageSize = 20;
	const [params, setParams] = usePageQuery();
	const query = queryValue(params, 'q') ?? '';
	const field = queryChoice(params, 'sort', ['title', 'status', 'date', 'tags', ''], '');
	const direction = queryChoice(params, 'order', ['asc', 'desc', ''], '');
	const ordering = useMemo<PostListSort | undefined>(() =>
		field && direction ? { field, direction } : undefined, [field, direction]);
	const [search, setSearch] = useState(query);
	useLayoutEffect(() => setSearch(query), [query]);
	const listSearch = params.size ? '?' + params : '';
	const feedback = useFeedback();
	const confirmDialog = useConfirmDialog(scope.key);
	const tableRef = useRef<TableRef>(null);
	const load = useCallback(
		async (page: number) => {
			const result = !target ? { posts: [], total: 0 } : ordering
				? await listPosts(target, query, page, pageSize, ordering)
				: await listPosts(target, query, page, pageSize);
			return { ...result, pageSize };
		},
		[target, query, pageSize, ordering]
	);
	const listIdentity = (text: string, sort?: PostListSort) =>
		JSON.stringify([scope.key, text, pageSize, sort?.field, sort?.direction]);
	const identity = listIdentity(query, ordering);
	const removal = useRef<{ identity: string; generation: number; path: string }>(undefined);
	const captureEdit = useTableEditMotion(tableRef, identity);
	const results = useAdminBatches(identity, load, postsOf, postKey, (page, data) => {
		if (page > 1) {
			captureEdit();
			return;
		}
		const removed = removal.current;
		removal.current = undefined;
		if (removed?.identity === identity && removed.generation === currentAuthGeneration() &&
			!data.posts.some((post) => post.path === removed.path)) captureEdit();
	});
	const captureRows = useTableRowMotion(tableRef, identity, scope.key, 'query',
		results.error ? 'failed' : results.data ? 'ready' : 'loading');
	const taxonomy = useAdminQuery(
		useCallback((signal: AbortSignal) => target ? getPostTaxonomy(target, signal) : Promise.resolve(null), [target])
	).data;
	const site = useAdminQuery(useCallback(
		(signal: AbortSignal) => siteId && scope.canEdit === undefined ? getSite(siteId, signal) : Promise.resolve(null),
		[siteId, scope.canEdit]
	)).data;
	const mounted = useRef(false);
	const reload = useRef(results.reload);
	reload.current = results.reload;
	useLayoutEffect(() => {
		mounted.current = true;
		return () => { mounted.current = false; };
	}, []);
	useLayoutEffect(() => {
		const content = tableScrollContent(tableRef.current);
		const viewport = content?.closest<HTMLElement>('#workspace') ?? content;
		if (viewport) viewport.scrollTop = 0;
	}, [identity]);
	useLayoutEffect(() => {
		const button = returnButton.current;
		if (!button || !isVisiblePageTransitionTarget(button)) return;
		const workspace = button.closest('.shell-content');
		if (document.activeElement === workspace || document.activeElement === document.body)
			button.focus({ preventScroll: true });
	}, [results.rows]);

	async function handleDelete(post: Post) {
		if (!target) return;
		const generation = currentAuthGeneration();
		const current = () => mounted.current && generation === currentAuthGeneration();
		try {
			const { etag } = await getPost(target, post.path);
			if (!current()) return;
			await deletePost(target, post.path, etag);
			if (current()) {
				removal.current = { identity, generation, path: post.path };
				reload.current();
			}
		} catch (err) {
			if (!current()) return;
			const key = apiErrorKey(err);
			if (key) feedback.warning(t(key));
		}
	}

	const editable =
		scope.canEdit ?? (site !== null && (site.role === 'owner' || site.role === 'editor'));
	function searchPosts(value: string, event?: { nativeEvent: Event }) {
		captureRows(listIdentity(value, ordering), event?.nativeEvent);
		setSearch(value);
		void setParams({ q: value || null }, true);
		if (value === query) results.reload();
	}

	function confirmDelete(post: Post, trigger: HTMLElement) {
		void confirmDialog({
			title: t('posts.deleteTitle', { title: post.title }),
			content: t('posts.deleteImpact'),
			okText: t('posts.delete'),
			cancelText: t('common.cancel'),
			okButtonProps: { danger: true },
			onOk: () => handleDelete(post),
			afterClose: () => {
				if (!trigger.isConnected && document.activeElement === document.body) {
					tableScrollContent(tableRef.current)?.focus();
				}
			}
		});
	}

	function categoryLabels(post: Post): string[] {
		const groups = taxonomy?.categoryGroups ?? [];
		return Array.from(new Set([post.category, ...(post.categories ?? [])].filter(Boolean).map((name) =>
			groups.find((group) => group.name === name || group.directory === name || group.aliases.includes(name))?.title ?? name
		)));
	}
	const searchBox = (
		<div className="control-group">
			<Input.Search
				className="posts-search"
				aria-label={t('posts.searchPlaceholder')}
				placeholder={t('posts.searchPlaceholder')}
				allowClear
				value={search}
				onChange={(event) => setSearch(event.target.value)}
				onSearch={searchPosts}
			/>
		</div>
	);
	const actions = (
		<div className="control-group">
			<ContentImpactAction target={target} resource="posts" />
			<Button type="primary" disabled={!editable} onClick={() => navigate(`${basePath}/new` + listSearch)}>
				<Trans text={t('posts.new')} />
			</Button>
		</div>
	);
	const { headerActive, tabs, pageRef } = usePostWorkspaceHeader('posts', { content: searchBox, actions });

	return (
		<div ref={pageRef} data-post-workspace={pageRef ? '' : undefined} className="page-stack page-stack--fill">
			{!headerActive ? (
				<div className="control-group">
					{tabs}
					{searchBox}
					{actions}
				</div>
			) : null}
			{results.error ? (
				<Alert
					type="error"
					showIcon
					title={t(results.error)}
					description={results.data ? t('common.staleData') : undefined}
					action={<RetryButton onClick={results.retry} />}
				/>
			) : null}
			<TablePanel className="fill-height">
				<DataTable<Post>
					className="posts-table"
					tableRef={tableRef}
					manualSorting
					rowKey="path"
					dataSource={results.rows}
					loading={results.loading && !results.data}
					pagination={false}
					locale={{ emptyText: results.error && !results.data ? null : query.trim() ? (
						<PostSearchEmpty onClear={() => searchPosts('')} />
					) : t('posts.empty') }}
					loadMore={{
						active: results.hasMore && !results.error,
						loading: results.loadingMore,
						onLoad: results.loadMore,
						scrollLabel: t('nav.posts')
					}}
					onChange={(_, __, sorter, extra) => {
						if (extra.action !== 'sort') return;
						const next = selectedTableSort(sorter) as PostListSort | undefined;
						captureRows(listIdentity(query, next));
						void setParams({ sort: next?.field, order: next?.direction }, true);
					}}
					columns={[
						{
							title: t('posts.titleColumn'),
							...sortColumn('title', ordering),
							render: (_, post) => (
								<>
										<PostListTitle post={post} basePath={basePath} />
									<div className="post-row-meta">
										<span className="tag-group">
											{categoryLabels(post).map((label) => <StatusTag key={label} kind="neutral">{label}</StatusTag>)}
										</span>
										<Typography.Text type="secondary" className="post-identifier">{post.slug}</Typography.Text>
									</div>
								</>
							)
						},
						{
							title: t('posts.draftColumn'),
							...sortColumn('status', ordering),
							dataIndex: 'draft',
							width: 90,
							render: (isDraft: boolean) =>
								isDraft ? (
									<StatusTag kind="warning">{t('posts.draft')}</StatusTag>
								) : (
									<StatusTag kind="success">{t('posts.published')}</StatusTag>
								)
						},
						{
							title: t('posts.dateColumn'),
							...sortColumn('date', ordering),
							dataIndex: 'date',
							width: 170,
							render: (_, post) => (
								<time dateTime={post.date} title={post.date}>
									{timeText(post.date)}
								</time>
							)
						},
						{
							title: t('posts.tagsColumn'),
							...sortColumn('tags', ordering),
							dataIndex: 'tags',
							render: (tags: string[]) => (
								<span className="tag-group">
									{(tags ?? []).map((tag) => (
										<StatusTag key={tag} kind="neutral">
											{tag}
										</StatusTag>
									))}
								</span>
							)
						},
						{
							title: t('admin.actions'),
							width: 170,
							render: (_, post) => (
								<div className="control-group">
									<Button
										size="small"
											ref={returnPath === `${basePath}/${encodeURIComponent(postRouteKey(post))}/edit` ? returnButton : undefined}
											onClick={() => {
												const editPath = `${basePath}/${encodeURIComponent(postRouteKey(post))}/edit`;
												const viewTransition = preparePostTitleTransition(editPath, post.title);
												void navigate(editPath + listSearch, viewTransition ? { viewTransition } : undefined);
											}}
									>
										{t('posts.edit')}
									</Button>
									{editable ? (
										<Button size="small" danger onClick={(event) => confirmDelete(post, event.currentTarget)}>
											{t('posts.delete')}
										</Button>
									) : null}
								</div>
							)
						}
					]}
				/>
			</TablePanel>
		</div>
	);
}
