import ContentImpactAction from '../ContentImpactAction';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Modal, Popconfirm, Space, type TableRef } from 'antd';
import { useFeedback } from '../../../lib/ui/feedback';
import { discardDraftOptions, useConfirmDialog } from '../../../lib/ui/confirmation';
import { useContentScope } from '../../../components/ContentScopeProvider';
import DataTable from '../../../components/DataTable';
import { useTableRowMotion } from '../../../lib/ui/useTableRowMotion';
import { TablePanel } from '../../../components/Panel';
import { usePostWorkspaceHeader } from './PostWorkspaceTabs';
import PostSearchEmpty from './PostSearchEmpty';
import {
	deletePostCategory,
	getPostDirectory,
	getPostTaxonomy,
	getPostVocabulary,
	putPostDirectory,
	putPostVocabulary,
	renamePostTag,
	type PostTaxonomy,
	type PostVocabulary,
	type PostVocabularyUpdate
} from '../../../lib/api/management';
import { useUnsavedGuard } from '../../../lib/editing/useUnsavedGuard';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { currentAuthGeneration, isTemporaryReadFailure } from '../../../lib/api/client';
import { t, type MessageKey } from '../../../lib/i18n/index';
import { RetryButton } from '../../../components/ActionButton';

type CategoryGroup = NonNullable<PostTaxonomy['categoryGroups']>[number];
type DirectoryDraft = {
	slug: string;
	title: string;
	originalTitle: string;
	etag: string;
	creating: boolean;
};
const EMPTY_CONTENT_DIGEST =
	'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

function fallbackGroups(taxonomy: PostTaxonomy): CategoryGroup[] {
	const rows: CategoryGroup[] = taxonomy.directories.map((entry) => ({
		name: entry.slug,
		title: entry.title,
		directory: entry.slug,
		aliases: [entry.slug],
		postCount: entry.postCount
	}));
	for (const term of taxonomy.categories) {
		if (!rows.some((entry) => entry.name === term.name))
			rows.push({
				name: term.name,
				title: term.name,
				aliases: [term.name],
				postCount: term.postCount
			});
	}
	return rows;
}

export default function PostVocabularyPage({ kind }: { kind: 'categories' | 'tags' }) {
	const scope = useContentScope();
	const target = scope.target;
	const feedback = useFeedback();
	const confirmDialog = useConfirmDialog(`${currentAuthGeneration()}:${scope.key}:${kind}`);
	const [query, setQuery] = useState('');
	const filter = query.trim().toLowerCase();
	const table = useRef<TableRef>(null);
	const captureRows = useTableRowMotion(table, filter, scope.key + ':' + kind);
	const [input, setInput] = useState('');
	const [directory, setDirectory] = useState<DirectoryDraft | null>(null);
	const [tagDraft, setTagDraft] = useState<{ original: string; value: string } | null>(null);
	const [taxonomy, setTaxonomy] = useState<PostTaxonomy | null>(null);
	const [vocabulary, setVocabulary] = useState<PostVocabulary | null>(null);
	const [etag, setEtag] = useState('');
	const [loading, setLoading] = useState(false);
	const [saving, setSaving] = useState(false);
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const epoch = useRef(0);
	const scopeEpoch = useRef(0);
	const controller = useRef<AbortController | null>(null);
	const editable = !errorKey && (scope.canEdit ?? vocabulary?.canEdit) === true && vocabulary?.canEdit === true;
	const directoryDirty =
		!!directory &&
		(directory.creating
			? !!directory.slug.trim() || !!directory.title.trim()
			: directory.title !== directory.originalTitle);
	const tagDirty = !!tagDraft && tagDraft.original !== tagDraft.value;
	const pendingChanges = input.trim() !== '' || directoryDirty || tagDirty || saving;
	useUnsavedGuard(pendingChanges);

	const load = useCallback(() => {
		if (!target) return;
		controller.current?.abort();
		const request = new AbortController();
		controller.current = request;
		const current = ++epoch.current;
		setLoading(true);
		setErrorKey(null);
		Promise.all([
			getPostTaxonomy(target, request.signal),
			getPostVocabulary(target, request.signal)
		])
			.then(([nextTaxonomy, nextVocabulary]) => {
				if (current !== epoch.current) return;
				setTaxonomy(nextTaxonomy);
				setVocabulary(nextVocabulary.vocabulary);
				setEtag(nextVocabulary.etag);
				setLoading(false);
			})
			.catch((err) => {
				if (current !== epoch.current || request.signal.aborted) return;
				if (!isTemporaryReadFailure(err)) {
					setTaxonomy(null);
					setVocabulary(null);
					setEtag('');
					setDirectory(null);
					setTagDraft(null);
				}
				setErrorKey(apiErrorKey(err) ?? 'error.generic');
				setLoading(false);
			});
	}, [target]);

	useEffect(() => {
		scopeEpoch.current++;
		setTaxonomy(null);
		setVocabulary(null);
		setEtag('');
		setInput('');
		setDirectory(null);
		setTagDraft(null);
		setQuery('');
		setSaving(false);
		load();
		return () => {
			epoch.current++;
			scopeEpoch.current++;
			controller.current?.abort();
		};
	}, [scope.key, load]);

	async function saveTerms(next: PostVocabularyUpdate, clearInput = false) {
		if (!target || !vocabulary || !editable || saving) return;
		const current = scopeEpoch.current;
		setSaving(true);
		try {
			const saved = await putPostVocabulary(target, next, etag);
			if (current !== scopeEpoch.current) return;
			setVocabulary(saved.vocabulary);
			setEtag(saved.etag);
			if (clearInput) setInput('');
			feedback.success(t('taxonomy.saved'));
			load();
		} catch (err) {
			if (current !== scopeEpoch.current) return;
			const key = apiErrorKey(err) ?? 'error.generic';
			feedback.warning(t(key));
			if (key === 'error.conflict') load();
		} finally {
			if (current === scopeEpoch.current) setSaving(false);
		}
	}

	function update(names: string[], remove: boolean) {
		if (!vocabulary || !names.length) return;
		if (
			!remove &&
			kind === 'tags' &&
			names.some((name) => taxonomy?.tags.some((term) => term.name === name))
		) {
			feedback.warning(t('taxonomy.exists'));
			return;
		}
		const existing = vocabulary[kind];
		const next = remove
			? existing.filter((entry) => !names.includes(entry))
			: Array.from(new Set([...existing, ...names]));
		if (!remove && next.length === existing.length) {
			feedback.warning(t('taxonomy.exists'));
			return;
		}
		void saveTerms(
			{
				version: 1,
				categories: kind === 'categories' ? next : vocabulary.categories,
				tags: kind === 'tags' ? next : vocabulary.tags
			},
			kind === 'tags' && !remove
		);
	}

	async function changeTag(from: string, to: string | null) {
		if (!target || !vocabulary || !editable || saving) return;
		const current = scopeEpoch.current;
		const generation = currentAuthGeneration();
		const isCurrent = () => current === scopeEpoch.current && generation === currentAuthGeneration();
		setSaving(true);
		try {
			const { result, etag: nextEtag } = await renamePostTag(target, from, to, etag);
			if (!isCurrent()) return;
			setVocabulary({ ...result.vocabulary, digest: result.digest, canEdit: vocabulary.canEdit });
			setEtag(nextEtag);
			feedback.success(t('taxonomy.tagUpdated', { count: result.changed }));
			setTagDraft(null);
			load();
		} catch (err) {
			if (isCurrent()) {
				const key = apiErrorKey(err);
				feedback.warning(t(key === 'error.contentExists' ? 'taxonomy.exists' : key === 'error.conflict' ? 'taxonomy.revisionConflict' : key ?? 'error.generic'));
				load();
			}
		} finally {
			if (isCurrent()) setSaving(false);
		}
	}

	function saveTag() {
		if (!tagDraft) return;
		const name = tagDraft.value.trim();
		if (!name || name === tagDraft.original) {
			if (name) setTagDraft(null);
			return;
		}
		if (taxonomy?.tags.some((tag) => tag.name === name)) {
			feedback.warning(t('taxonomy.exists'));
			return;
		}
		void confirmDialog({
			title: t('taxonomy.tagRenameConfirm'),
			okText: t('common.save'),
			cancelText: t('admin.cancel'),
			onOk: () => changeTag(tagDraft.original, name)
		});
	}

	async function editDirectory(slug: string) {
		if (!target || !editable || saving) return;
		const current = scopeEpoch.current;
		setSaving(true);
		try {
			const result = await getPostDirectory(target, slug);
			if (current === scopeEpoch.current)
				setDirectory({
					slug,
					title: result.directory.title,
					originalTitle: result.directory.title,
					etag: result.etag,
					creating: false
				});
		} catch (err) {
			if (current === scopeEpoch.current)
				feedback.warning(t(apiErrorKey(err) ?? 'error.generic'));
		} finally {
			if (current === scopeEpoch.current) setSaving(false);
		}
	}

	async function saveDirectory() {
		if (!target || !directory || !vocabulary || !editable || saving) return;
		const slug = directory.slug.trim();
		const title = directory.title.trim();
		if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) {
			feedback.warning(t('taxonomy.invalidCategory'));
			return;
		}
		if (!title) return;
		if (directory.creating && taxonomy?.directories.some((entry) => entry.slug === slug)) {
			feedback.warning(t('taxonomy.directoryExists'));
			return;
		}
		const current = scopeEpoch.current;
		setSaving(true);
		try {
			let currentETag = directory.etag;
			if (directory.creating) {
				const latest = await getPostDirectory(target, slug);
				if (current !== scopeEpoch.current) return;
				if (latest.directory.digest !== EMPTY_CONTENT_DIGEST) {
					feedback.warning(t('taxonomy.directoryExists'));
					load();
					return;
				}
				currentETag = latest.etag;
			}
			await putPostDirectory(target, slug, title, currentETag);
			if (current !== scopeEpoch.current) return;
			setDirectory(null);
			feedback.success(t('taxonomy.directorySaved'));
			load();
		} catch (err) {
			if (current !== scopeEpoch.current) return;
			const key = apiErrorKey(err) ?? 'error.generic';
			feedback.warning(t(key === 'error.contentExists' ? 'taxonomy.directoryExists' : key));
			if (key === 'error.conflict' && !directory.creating) {
				try {
					const latest = await getPostDirectory(target, slug);
					if (current === scopeEpoch.current)
						setDirectory((draft) =>
							draft && draft.slug === slug
								? { ...draft, etag: latest.etag, originalTitle: latest.directory.title }
								: draft
						);
				} catch {
					/* Keep the draft for retry. */
				}
			}
		} finally {
			if (current === scopeEpoch.current) setSaving(false);
		}
	}

	async function removeCategory(slug: string, expectedTitle: string) {
		if (!target || !editable || saving) return;
		const current = scopeEpoch.current;
		setSaving(true);
		try {
			const latest = await getPostDirectory(target, slug);
			if (current !== scopeEpoch.current) return;
			if (latest.directory.title !== expectedTitle) {
				feedback.warning(t('taxonomy.categoryChanged'));
				load();
				return;
			}
			await deletePostCategory(target, slug, latest.etag);
			if (current !== scopeEpoch.current) return;
			feedback.success(t('taxonomy.categoryRemoved'));
			load();
		} catch (err) {
			if (current === scopeEpoch.current) {
				feedback.warning(t(apiErrorKey(err) ?? 'error.generic'));
				load();
			}
		} finally {
			if (current === scopeEpoch.current) setSaving(false);
		}
	}

	function closeDirectory() {
		if (saving) return;
		if (!directoryDirty) {
			setDirectory(null);
			return;
		}
		void confirmDialog({ ...discardDraftOptions(), okText: t('posts.discardLocal') }).then((confirmed) => {
			if (confirmed) setDirectory(null);
		});
	}

	function closeTag() {
		if (saving) return;
		if (!tagDirty) {
			setTagDraft(null);
			return;
		}
		void confirmDialog({ ...discardDraftOptions(), okText: t('posts.discardLocal') }).then((confirmed) => {
			if (confirmed) setTagDraft(null);
		});
	}

	function updateSearch(value: string, event?: Event) {
		captureRows(value.trim().toLowerCase(), event);
		setQuery(value);
	}

	const search = (
		<Input.Search
			aria-label={t('taxonomy.search')}
			placeholder={t('taxonomy.search')}
			value={query}
			onChange={(event) => updateSearch(event.target.value, event.nativeEvent)}
			allowClear
		/>
	);
	const actions = (
		<div className="control-group">
			<ContentImpactAction target={target} resource="posts" pendingChanges={pendingChanges} />
			{kind === 'categories' ? (
				<Button
					type="primary"
					disabled={!editable || saving}
					onClick={() =>
						setDirectory({ slug: '', title: '', originalTitle: '', etag: '', creating: true })
					}
				>
					{t('taxonomy.addCategory')}
				</Button>
			) : (
				<Space.Compact>
					<Input
						aria-label={t('taxonomy.tagInput')}
						placeholder={t('taxonomy.tagInput')}
						value={input}
						onChange={(event) => setInput(event.target.value)}
						onPressEnter={(event) => {
							if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
							event.preventDefault();
							const name = input.trim();
							if (name) update([name], false);
						}}
						disabled={!editable || saving}
					/>
					<Button
						type="primary"
						loading={saving}
						disabled={!editable || !input.trim()}
						onClick={() => update([input.trim()], false)}
					>
						{t('taxonomy.add')}
					</Button>
				</Space.Compact>
			)}
		</div>
	);
	const { headerActive, tabs, pageRef } = usePostWorkspaceHeader(kind, { content: search, actions });
	const groups = (taxonomy?.categoryGroups ?? (taxonomy ? fallbackGroups(taxonomy) : [])).filter(
		(entry) =>
			`${entry.name} ${entry.title} ${entry.aliases.join(' ')}`
				.toLowerCase()
				.includes(filter)
	);
	const terms = (taxonomy?.tags ?? []).filter((term) =>
		term.name.toLowerCase().includes(filter)
	);
	const emptyText = errorKey && taxonomy === null ? null : query.trim() ? (
		<PostSearchEmpty onClear={() => updateSearch('')} />
	) : t('taxonomy.empty');

	return (
		<div ref={pageRef} data-post-workspace={pageRef ? '' : undefined} className="page-stack page-stack--fill">
			{!headerActive ? (
				<div className="control-group">
					{tabs}
					{search}
					{actions}
				</div>
			) : null}
			{errorKey ? (
				<Alert
					type="error"
					showIcon
					title={t(errorKey)}
					description={taxonomy !== null ? t('common.staleData') : undefined}
					action={<RetryButton onClick={load} />}
				/>
			) : null}
			<TablePanel className="fill-height">
				{kind === 'categories' ? (
					<DataTable<CategoryGroup>
						className="taxonomy-table"
						tableRef={table}
						scrollLabel={t('taxonomy.categories')}
						scrollFade={false}
						rowKey="name"
						dataSource={groups}
						loading={loading}
						locale={{ emptyText }}
						pagination={false}
						columns={[
							{
								title: t('taxonomy.categoryName'),
								dataIndex: 'title',
								render: (_, group) => (
									<>
										{group.title}
										{group.directory && group.directory !== group.title ? (
											<div className="subtle">{group.directory}</div>
										) : null}
									</>
								)
							},
							{ title: t('taxonomy.count'), dataIndex: 'postCount', width: 110 },
							{
								title: t('admin.actions'),
								width: 220,
								render: (_, group) => {
									const registered = group.aliases.some((name) =>
										vocabulary?.categories.includes(name)
									);
									return (
										<div className="control-group">
											{group.directory ? (
												<Button
													size="small"
													disabled={!editable || saving}
													onClick={() => void editDirectory(group.directory!)}
												>
													{t('posts.edit')}
												</Button>
											) : null}
											{group.directory && group.postCount === 0 ? (
												<Popconfirm title={t('taxonomy.removeConfirm')}
													onConfirm={() => void removeCategory(group.directory!, group.title)}>
													<Button danger size="small" disabled={!editable || saving}>{t('taxonomy.remove')}</Button>
												</Popconfirm>
											) : null}
											{registered && !group.directory && group.postCount === 0 ? (
												<Popconfirm
													title={t('taxonomy.removeConfirm')}
													onConfirm={() => update(group.aliases, true)}
												>
													<Button danger size="small" disabled={!editable || saving}>
														{t('taxonomy.remove')}
													</Button>
												</Popconfirm>
											) : null}
										</div>
									);
								}
							}
						]}
					/>
				) : (
					<DataTable<(typeof terms)[number]>
						className="taxonomy-table"
						tableRef={table}
						scrollLabel={t('taxonomy.tags')}
						scrollFade={false}
						rowKey="name"
						dataSource={terms}
						loading={loading}
						locale={{ emptyText }}
						pagination={false}
						columns={[
							{ title: t('taxonomy.name'), dataIndex: 'name' },
							{ title: t('taxonomy.count'), dataIndex: 'postCount', width: 110 },
							{
								title: t('admin.actions'),
								width: 180,
								render: (_, term) => (
									<div className="control-group">
										<Button size="small" disabled={!editable || saving} onClick={() => setTagDraft({ original: term.name, value: term.name })}>
											{t('posts.edit')}
										</Button>
										<Popconfirm
											title={t('taxonomy.tagDeleteConfirm')}
											onConfirm={() => changeTag(term.name, null)}
										>
											<Button danger size="small" disabled={!editable || saving}>
												{t('taxonomy.remove')}
											</Button>
										</Popconfirm>
									</div>
								)
							}
						]}
					/>
				)}
			</TablePanel>
			<Modal
				title={t('taxonomy.editTag')}
				open={!!tagDraft}
				onCancel={closeTag}
				onOk={saveTag}
				confirmLoading={saving}
				okButtonProps={{ disabled: !tagDraft?.value.trim() }}
				okText={t('common.save')}
				cancelText={t('admin.cancel')}
			>
				<Input
					aria-label={t('taxonomy.tagInput')}
					value={tagDraft?.value ?? ''}
					disabled={saving}
					onChange={(event) => setTagDraft((draft) => draft ? { ...draft, value: event.target.value } : draft)}
				/>
			</Modal>
			<Modal
				title={t(directory?.creating ? 'taxonomy.addCategory' : 'taxonomy.editCategory')}
				open={!!directory}
				onCancel={closeDirectory}
				onOk={() => void saveDirectory()}
				confirmLoading={saving}
				okButtonProps={{ disabled: !directory?.slug.trim() || !directory?.title.trim() }}
				okText={t('common.save')}
				cancelText={t('common.cancel')}
			>
				{directory ? (
					<Space orientation="vertical" style={{ width: '100%' }}>
						<label htmlFor="directory-slug">{t('taxonomy.categorySlug')}</label>
						<Input
							id="directory-slug"
							value={directory.slug}
							disabled={!directory.creating || saving}
							onChange={(event) => setDirectory({ ...directory, slug: event.target.value })}
						/>
						<label htmlFor="directory-title">{t('taxonomy.directoryTitle')}</label>
						<Input
							id="directory-title"
							value={directory.title}
							disabled={saving}
							onChange={(event) => setDirectory({ ...directory, title: event.target.value })}
						/>
					</Space>
				) : null}
			</Modal>
		</div>
	);
}
