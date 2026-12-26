import IntegrationLink from '../../../components/IntegrationLink';
import ContentImpactAction from '../ContentImpactAction';
import { postRouteKey } from './postRoute';
import { initialPostTitle } from './postTitleTransition';
import { pageTransitionSupported, useSharedPageTitle } from '../../../lib/navigation/pageTransition';
import PostRevisionHistoryAction from './PostRevisionHistoryAction';
import {
	lazy,
	Suspense,
	useCallback,
	useDeferredValue,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
	Alert,
	Button,
	Form,
	Input,
	Popconfirm,
	Select,
	Switch,
	Typography,
	type InputRef
} from 'antd';
import { useFeedback } from '../../../lib/ui/feedback';
import Icon from '../../../components/icons/Icon';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import { AiAction, RetryButton } from 'manager-ui/buttons';
import { PageTabs, usePageHeader } from 'manager-ui/forms';
import { PageLoading, StatusTag } from 'manager-ui/indicators';
import { useContentScope } from '../../../components/ContentScopeProvider';
import { draftPost } from '../../../lib/api/content';
import { currentAuthGeneration } from '../../../lib/api/client';
import PostDateInput, { isValidPostDate } from './PostDateInput';
import MarkdownToolbar from './MarkdownToolbar';
import { useMarkdownSync } from './useMarkdownSync';
import type { SelectionInput } from '../../../lib/ui/selectionMotion';
import { useReducedMotion } from '../../../lib/ui/useReducedMotion';
import {
	createPost,
	getPost,
	getPostTaxonomy,
	getSite,
	putPost,
	postPreviewImageURL,
	type Post,
	type PostTaxonomy,
	type Site
} from '../../../lib/api/management';
import { useUnsavedGuard } from '../../../lib/editing/useUnsavedGuard';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { t, type MessageKey } from '../../../lib/i18n/index';
import { Temporal } from '../../../lib/time/temporal';

const MarkdownPreview = lazy(() => import('./MarkdownPreview'));

interface PostForm {
	category: string;
	slug: string;
	title: string;
	date: string;
	lastmod: string;
	draft: boolean;
	categories: string[];
	tags: string[];
	description: string;
	cover: string;
	coverAlt: string;
	coverSource: string;
	coverSourceLink: string;
	body: string;
}

function toForm(post: Partial<Post>): PostForm {
	const categories = [...(post.categories ?? [])];
	if (post.category && !categories.includes(post.category)) categories.unshift(post.category);
	return {
		category: post.category ?? '',
		slug: post.slug ?? '',
		title: post.title ?? '',
		date: post.date ?? '',
		lastmod: post.lastmod ?? '',
		draft: post.draft ?? false,
		categories,
		tags: [...(post.tags ?? [])],
		description: post.description ?? '',
		cover: post.cover ?? '',
		coverAlt: post.coverAlt ?? '',
		coverSource: post.coverSource ?? '',
		coverSourceLink: post.coverSourceLink ?? '',
		body: post.body ?? ''
	};
}

function toBody(values: PostForm): Partial<Post> {
	const categories = (values.categories ?? []).filter((value) => value.trim() !== '');
	return {
		...values,
		category: categories[0] ?? '',
		categories,
		tags: (values.tags ?? []).filter((value) => value.trim() !== '')
	};
}

function sameForm(a: PostForm, b: PostForm): boolean {
	return JSON.stringify(toBody(a)) === JSON.stringify(toBody(b));
}

function missingRevisionCategories(categories: string[], taxonomy: PostTaxonomy) {
	const groups = taxonomy.categoryGroups;
	if (!groups) {
		const known = new Set([...taxonomy.categories.map((item) => item.name), ...taxonomy.directories.map((item) => item.slug)]);
		return categories.filter((name) => !known.has(name));
	}
	return categories.filter((name) =>
		!groups.some((group) => group.name === name) &&
		groups.filter((group) => group.aliases.includes(name)).length !== 1
	);
}

function currentTimestamp(): string {
	return Temporal.Now.instant().toString({ smallestUnit: 'millisecond' });
}

export default function PostEditorPage({ mode }: { mode: 'new' | 'edit' }) {
	const { siteId, postPath } = useParams<{ siteId: string; postPath: string }>();
	const scope = useContentScope();
	const editorIdentity = `${scope.key}:${postPath ?? 'new'}`;
	const target = scope.target;
	const navigate = useNavigate();
	const basePath = siteId ? `/sites/${encodeURIComponent(siteId)}/posts` : '/content/posts';
	const { pathname: editorPath, search: listSearch } = useLocation();
	const authGeneration = currentAuthGeneration();
	const [transitionOrigin] = useState(() => ({
		path: editorPath,
		generation: authGeneration,
		title: initialPostTitle(editorPath)
	}));
	const transitionTitle = transitionOrigin.path === editorPath && transitionOrigin.generation === authGeneration
		? transitionOrigin.title
		: undefined;
	const [form] = Form.useForm<PostForm>();
	const bodyRef = useRef<TextAreaRef>(null);
	const previewRef = useRef<HTMLElement>(null);
	const previewCursorRef = useRef<HTMLSpanElement>(null);
	const bodyTextarea = useCallback(() => bodyRef.current?.resizableTextArea?.textArea ?? null, []);
	const bodyId = useId();
	const [titleInvalid, setTitleInvalid] = useState(false);
	const feedback = useFeedback();
	const [site, setSite] = useState<Site | null>(null);
	const [editing, setEditing] = useState<Post | null>(null);
	const [baseline, setBaseline] = useState<PostForm | null>(null);
	const [draft, setDraft] = useState<PostForm | null>(null);
	const [digest, setDigest] = useState('');
	const [saving, setSaving] = useState(false);
	const [restoredRevision, setRestoredRevision] = useState(false);
	const [conflict, setConflict] = useState(false);
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const titleTransition = useSharedPageTitle(basePath, editorPath, mode === 'edit' && !!(draft?.title || transitionTitle) && !errorKey);
	const titleInput = useRef<InputRef>(null);
	const setTitleInput = useCallback((node: InputRef | null) => {
		titleInput.current = node;
		const cleanup = titleTransition(node?.input ?? null);
		if (node) return () => {
			cleanup?.();
			if (titleInput.current === node) titleInput.current = null;
		};
	}, [titleTransition]);
	const [reload, setReload] = useState(0);
	const touched = useRef<Set<keyof PostForm>>(new Set());
	const [view, setView] = useState('split');
	const editorBody = useRef<HTMLDivElement>(null);
	const viewInput = useRef<SelectionInput | undefined>(undefined);
	const viewTransition = useRef<ViewTransition | undefined>(undefined);
	const viewRevision = useRef(0);
	const previousView = useRef(view);
	const reducedMotion = useReducedMotion();
	const [taxonomy, setTaxonomy] = useState<PostTaxonomy | null>(null);
	const [taxonomyError, setTaxonomyError] = useState<MessageKey | null>(null);
	const [taxonomyLoading, setTaxonomyLoading] = useState(false);
	const editorEpoch = useRef(0);
	const taxonomyEpoch = useRef(0);
	const taxonomyController = useRef<AbortController | null>(null);
	const canonicalPath = useRef<string | null>(null);
	const updateBody = useCallback((body: string) => {
		form.setFieldsValue({ body });
		setDraft(form.getFieldsValue(true) as PostForm);
		touched.current.add('body');
	}, [form]);
	const emptyToc = useCallback(() => feedback.info(t('posts.tocEmpty')), [feedback]);
	const dirty = !!baseline && !!draft && !sameForm(baseline, draft);
	const previewBody = useDeferredValue(draft?.body ?? '');
	useMarkdownSync({
		textarea: bodyTextarea,
		preview: previewRef,
		cursor: previewCursorRef,
		source: draft?.body ?? '',
		rendered: previewBody,
		enabled: view === 'split' && !!baseline
	});
	const editable =
		scope.canEdit ?? (site !== null && (site.role === 'owner' || site.role === 'editor'));
	useUnsavedGuard(dirty || saving);

	useLayoutEffect(() => {
		const skip = () => viewTransition.current?.skipTransition();
		window.addEventListener('resize', skip);
		return () => {
			window.removeEventListener('resize', skip);
			skip();
		};
	}, [reducedMotion]);

	useLayoutEffect(() => {
		const previous = previousView.current;
		previousView.current = view;
		if (!reducedMotion || previous === view) return;
		const animations: Animation[] = [];
		for (const [pane, selector] of [['preview', '.post-editor-preview'], ['write', '.post-editor-source']] as const) {
			if ((previous !== 'split' && previous !== pane) && (view === 'split' || view === pane)) {
				const element = editorBody.current?.querySelector(selector);
				if (typeof element?.animate === 'function') {
					animations.push(element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 }));
				}
			}
		}
		return () => { for (const animation of animations) animation.cancel(); };
	}, [view, reducedMotion]);

	function changeView(next: string) {
		const source = viewInput.current;
		viewInput.current = undefined;
		const active = viewTransition.current;
		if (next === view && !active) return;
		const revision = ++viewRevision.current;
		if (active || reducedMotion ||
			typeof document.startViewTransition !== 'function' ||
			!globalThis.CSS?.supports('selector(:active-view-transition-type(post-editor-view))')) {
			active?.skipTransition();
			setView(next);
			return;
		}
		const input = source ?? (matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse');
		const nextTransition = document.startViewTransition({
			types: ['post-editor-view', `post-editor-view-${input}`],
			update: () => {
				if (viewRevision.current === revision) flushSync(() => setView(next));
			}
		});
		viewTransition.current = nextTransition;
		const done = () => {
			if (viewTransition.current === nextTransition) viewTransition.current = undefined;
		};
		void nextTransition.finished.then(done, done);
	}
	useLayoutEffect(() => {
		const input = titleInput.current?.input;
		if (!transitionTitle || !input || !baseline || !editable) return;
		if (document.activeElement === document.getElementById('workspace'))
			input.focus({ preventScroll: true });
	}, [transitionTitle, baseline, editable]);

	const loadTaxonomy = useCallback(() => {
		if (!target) return;
		taxonomyController.current?.abort();
		const controller = new AbortController();
		taxonomyController.current = controller;
		const epoch = ++taxonomyEpoch.current;
		setTaxonomyLoading(true);
		setTaxonomyError(null);
		getPostTaxonomy(target, controller.signal)
			.then((value) => {
				if (epoch !== taxonomyEpoch.current) return;
				setTaxonomy(value);
				setTaxonomyLoading(false);
			})
			.catch((err) => {
				if (epoch !== taxonomyEpoch.current || controller.signal.aborted) return;
				setTaxonomyError(apiErrorKey(err) ?? 'error.generic');
				setTaxonomyLoading(false);
			});
	}, [target]);

	useEffect(() => {
		setTaxonomy(null);
		loadTaxonomy();
		return () => {
			taxonomyEpoch.current++;
			taxonomyController.current?.abort();
		};
	}, [scope.key, loadTaxonomy]);

	useEffect(() => {
		let active = true;
		setSite(null);
		if (siteId && scope.canEdit === undefined) {
			getSite(siteId)
				.then((value) => {
					if (active) setSite(value);
				})
				.catch(() => {});
		}
		return () => {
			active = false;
		};
	}, [siteId, scope.key, scope.canEdit]);

	useEffect(() => {
		if (!target) return;
		const epoch = ++editorEpoch.current;
		setEditing(null);
		setBaseline(null);
		setDraft(null);
		setRestoredRevision(false);
		setDigest('');
		setSaving(false);
		setConflict(false);
		setTitleInvalid(false);
		touched.current = new Set();
		setErrorKey(null);
		canonicalPath.current = null;
		form.resetFields();
		const apply = (post: Post | null, values: PostForm, etag: string) => {
			if (epoch !== editorEpoch.current) return;
			setEditing(post);
			if (post?.id && postPath === post.id) canonicalPath.current = postRouteKey(post);
			setBaseline(values);
			setDraft(values);
			setDigest(etag);
			form.setFieldsValue(values);
		};
		if (mode === 'new') {
			apply(null, toForm({ date: currentTimestamp() }), '');
		} else if (postPath) {
			getPost(target, postPath)
				.then(({ post, etag }) => apply(post, toForm(post), etag))
				.catch((err) => {
					if (epoch !== editorEpoch.current) return;
					const key = apiErrorKey(err);
					if (key === 'error.unauthenticated') navigate('/login');
					else setErrorKey(key ?? 'error.generic');
				});
		} else setErrorKey('error.generic');
		return () => {
			editorEpoch.current++;
		};
	}, [scope.key, postPath, mode, reload]);

	useEffect(() => {
		if (!dirty && !saving && canonicalPath.current && canonicalPath.current !== postPath) {
			const path = canonicalPath.current;
			canonicalPath.current = null;
			navigate(`${basePath}/${encodeURIComponent(path)}/edit` + listSearch, { replace: true });
		}
	}, [dirty, saving, postPath, basePath, listSearch, navigate, editing]);

	async function save(values: PostForm) {
		if (!target || !editable || saving || (restoredRevision && (!taxonomy || taxonomyLoading || taxonomyError))) return;
		const epoch = editorEpoch.current;
		const original = toBody(values);
		const submitted = {
			...original,
			lastmod: touched.current.has('lastmod') ? original.lastmod : currentTimestamp()
		};
		setSaving(true);
		try {
			const { post: saved, etag: nextEtag } = editing
				? await putPost(target, editing.path, submitted, digest)
				: await createPost(target, submitted);
			if (epoch !== editorEpoch.current) return;
			const current = form.getFieldsValue(true) as PostForm;
			const savedForm = toForm(saved);
			const newerFields = (Object.keys(current) as (keyof PostForm)[]).filter(
				(key) => JSON.stringify(current[key]) !== JSON.stringify((original as PostForm)[key])
			);
			const next = { ...savedForm };
			for (const field of newerFields) Object.assign(next, { [field]: current[field] });
			setEditing(saved);
			setDigest(nextEtag);
			setBaseline(savedForm);
			setRestoredRevision(false);
			setConflict(false);
			form.setFieldsValue(next);
			setDraft(next);
			touched.current = new Set(newerFields);
			if (newerFields.length) feedback.info(t('posts.newerEditsKept'));
			canonicalPath.current = postRouteKey(saved);
			feedback.success(t('posts.saved'));
			if (epoch === editorEpoch.current) loadTaxonomy();
		} catch (err) {
			if (epoch !== editorEpoch.current) return;
			const key = apiErrorKey(err);
			if (key === 'error.conflict') setConflict(true);
			else {
				if (restoredRevision && key === 'error.notFound') loadTaxonomy();
				feedback.warning(t(key === 'error.contentExists' ? 'posts.identifierExists' : key ?? 'error.generic'));
			}
		} finally {
			if (epoch === editorEpoch.current) setSaving(false);
		}
	}

	async function syncAfterConflict(keepChanges = true) {
		if (!target || !editing || saving) return;
		const epoch = editorEpoch.current;
		const beforeRequest = toBody(form.getFieldsValue(true) as PostForm);
		setSaving(true);
		try {
			const { post, etag } = await getPost(target, editing.path);
			if (epoch !== editorEpoch.current) return;
			const server = toForm(post);
			const current = form.getFieldsValue(true) as PostForm;
			const merged = { ...server };
			const keep = keepChanges
				? touched.current
				: new Set(
						(Object.keys(current) as (keyof PostForm)[]).filter(
							(field) => JSON.stringify(current[field]) !== JSON.stringify(beforeRequest[field])
						)
					);
			for (const field of keep) Object.assign(merged, { [field]: current[field] });
			touched.current = new Set(keep);
			setEditing(post);
			setBaseline(server);
			setDigest(etag);
			form.setFieldsValue(merged);
			setDraft(merged);
			setConflict(false);
			feedback.info(t(keepChanges ? 'posts.conflictSynced' : 'posts.conflictDiscarded'));
		} catch (err) {
			if (epoch === editorEpoch.current)
				feedback.warning(t(apiErrorKey(err) ?? 'error.generic'));
		} finally {
			if (epoch === editorEpoch.current) setSaving(false);
		}
	}

	const headerContent = (
		<div className="control-group">
			<Button
				type="text"
				icon={<Icon name="arrowLeft" size={16} />}
				onClick={() => navigate(basePath + listSearch, mode === 'edit' && pageTransitionSupported(true) ? { viewTransition: true } : undefined)}
			>
				{t('posts.back')}
			</Button>
			<Input
				className="post-editor-title"
				ref={setTitleInput}
				aria-label={t('posts.fieldTitle')}
				aria-required="true"
				aria-invalid={titleInvalid}
				placeholder={t('posts.fieldTitle')}
				status={titleInvalid ? 'error' : undefined}
				value={draft?.title ?? (!errorKey ? transitionTitle : undefined) ?? ''}
				disabled={!editable || !baseline}
				maxLength={300}
				onChange={(event) => {
					form.setFieldsValue({ title: event.target.value });
					setDraft(form.getFieldsValue(true) as PostForm);
					touched.current.add('title');
					setTitleInvalid(false);
				}}
			/>
			{baseline ? (
				<StatusTag kind={dirty || !editing ? 'warning' : 'success'}>
					{t(dirty || !editing ? 'posts.unsaved' : 'posts.savedStatus')}
				</StatusTag>
			) : null}
		</div>
	);
	const headerActions = (
		<div className="control-group">
			{target && editing && (
				<>
					<ContentImpactAction key={editorIdentity} target={target} resource="posts" postId={editing.id ?? editing.path} pendingChanges={dirty || saving || conflict} />
					<PostRevisionHistoryAction key={`history-${editorIdentity}`} target={target} post={editing}
						editable={editable} dirty={dirty} busy={saving || conflict}
						onRestore={(revision) => {
							if (saving || conflict || dirty || !editable || !baseline) return;
							const values = toForm(revision);
							setRestoredRevision(true);
							loadTaxonomy();
							const changedFields = (Object.keys(values) as (keyof PostForm)[]).filter(
								(field) => JSON.stringify(values[field]) !== JSON.stringify(baseline[field])
							);
							form.setFieldsValue(values);
							setDraft(values);
							touched.current = new Set(changedFields);
							feedback.info(t('workflow.restored'));
						}} />
				</>
			)}
			<PageTabs
				value={view}
				onChange={changeView}
				onSelectionInput={(_, input) => { viewInput.current = input; }}
				ariaLabel={t('posts.editorMode')}
				options={[
					{ value: 'write', label: t('posts.write') },
					{ value: 'split', label: t('posts.split') },
					{ value: 'preview', label: t('posts.preview') }
				]}
			/>
			<Button
				type="primary"
				loading={saving}
				disabled={!editable || !baseline || (!!editing && !dirty) || (restoredRevision && (!taxonomy || taxonomyLoading || !!taxonomyError))}
				onClick={() => form.submit()}
			>
				{t('common.save')}
			</Button>
		</div>
	);
	const headerActive = usePageHeader({ leading: headerContent, actions: headerActions });
	const dateRule = {
		validator: async (_: unknown, value?: string) => {
			if (value && !isValidPostDate(value)) throw new Error(t('posts.dateInvalid'));
		}
	};
	const missingCategories = restoredRevision && taxonomy && draft ? missingRevisionCategories(draft.categories, taxonomy) : [];
	const restoredTags = restoredRevision && taxonomy && draft ? draft.tags.filter((tag) => !taxonomy.tags.some((item) => item.name === tag)) : [];
	const categoryOptions = taxonomy?.categoryGroups
		? taxonomy.categoryGroups.map((group) => ({
				value: group.name,
				label: group.title
			}))
		: [
				...(taxonomy?.categories ?? []).map((entry) => ({ value: entry.name, label: entry.name })),
				...(taxonomy?.directories ?? [])
					.filter((entry) => !(taxonomy?.categories ?? []).some((term) => term.name === entry.slug))
					.map((entry) => ({ value: entry.slug, label: entry.title }))
			];

	return (
		<div className="page-stack page-stack--fill post-editor-page">
			{!headerActive ? (
				<div className="post-editor-fallback">
					{headerContent}
					{headerActions}
				</div>
			) : null}
			{errorKey ? (
				<Alert
					type="error"
					showIcon
					title={t(errorKey)}
					action={
						<RetryButton onClick={() => setReload((value) => value + 1)} />
					}
				/>
			) : null}
			{conflict ? (
				<Alert
					type="warning"
					showIcon
					title={t('posts.conflictTitle')}
					description={t('posts.conflictBody')}
					action={
						<div className="control-group">
							<Button size="small" disabled={saving} onClick={() => void syncAfterConflict()}>
								{t('posts.conflictAction')}
							</Button>
							<Popconfirm
								title={t('posts.discardConfirm')}
								onConfirm={() => void syncAfterConflict(false)}
							>
								<Button size="small" danger disabled={saving}>
									{t('posts.discardLocal')}
								</Button>
							</Popconfirm>
						</div>
					}
				/>
			) : null}
			{!baseline && !errorKey ? <PageLoading /> : null}
			<Form
				form={form}
				layout="vertical"
				className="post-editor-form fill-height"
				style={baseline ? undefined : { display: 'none' }}
				disabled={!editable}
				onFinish={(values) => void save({ ...form.getFieldsValue(true), ...values } as PostForm)}
				onFinishFailed={({ errorFields }) => {
					if (restoredRevision && errorFields.some((field) => field.name[0] === 'categories')) form.scrollToField('categories', { focus: true });
					if (errorFields.some((field) => field.name[0] === 'title')) {
						setTitleInvalid(true);
						feedback.warning(t('posts.titleRequired'));
					}
				}}
				onValuesChange={(changed) => {
					if (changed.categories) form.setFieldValue('category', changed.categories[0] ?? '');
					setDraft(form.getFieldsValue(true) as PostForm);
					touched.current = new Set([
						...touched.current,
						...(Object.keys(changed) as (keyof PostForm)[]),
						...(changed.categories ? ['category' as const] : [])
					]);
				}}
			>
				<Form.Item
					name="title"
					hidden
					rules={[{ required: true, whitespace: true, message: t('posts.titleRequired') }]}
				>
					<Input />
				</Form.Item>
				<Form.Item name="category" hidden><Input /></Form.Item>
				<div className="post-editor-layout">
					<section className="post-editor-writing">
						{baseline ? <MarkdownToolbar
							key={editorIdentity}
							value={draft?.body ?? ''}
							disabled={!editable || !baseline || view === 'preview'}
							controls={bodyId}
							textarea={bodyTextarea}
							onEmptyToc={emptyToc}
							onChange={updateBody}
						/> : null}
						<div ref={editorBody} className={`post-editor-body post-editor-body--${view}`}>
							<Form.Item
								name="body"
								className="post-editor-source"
							>
								<Input.TextArea key={editorIdentity} id={bodyId} ref={bodyRef}
									aria-label={t('posts.fieldBody')} spellCheck />
							</Form.Item>
							<section ref={previewRef} className="post-editor-preview" aria-label={t('posts.preview')}>
								<span ref={previewCursorRef} className="post-preview-cursor" hidden aria-hidden="true" />
								{previewBody ? (
									<Suspense fallback={<PageLoading spec="section" />}>
										<MarkdownPreview
											source={previewBody}
											imageURL={
												target ? (source) => postPreviewImageURL(target, source) : undefined
											}
										/>
									</Suspense>
								) : (
									<Typography.Text type="secondary">{t('posts.previewEmpty')}</Typography.Text>
								)}
							</section>
						</div>
					</section>
					<aside className="post-editor-properties" aria-label={t('posts.properties')}>
						{editable && (
							<AiAction
								label={t('ai.draftPost')}
								title={<span className="control-group">{t('ai.draftTitle')}<IntegrationLink service="ai" /></span>}
								disabled={saving}
								run={async () => {
									const title = String(form.getFieldValue('title') ?? '');
									const body = String(form.getFieldValue('body') ?? '');
									const draft = await draftPost(title, body);
									const tags = (form.getFieldValue('tags') as string[] | undefined) ?? [];
									form.setFieldsValue({
										description: draft.description || form.getFieldValue('description'),
										// Suggested tags join the existing ones; duplicates and blanks are dropped.
										tags: [...new Set([...tags, ...draft.tags].map((tag) => tag.trim()).filter(Boolean))]
									});
								}}
							/>
						)}
						<Form.Item
							name="date"
							label={t('posts.fieldDate')}
							rules={[{ required: true, message: t('posts.dateRequired') }, dateRule]}
						>
							<PostDateInput label={t('posts.fieldDate')} disabled={!editable} />
						</Form.Item>
						<Form.Item name="lastmod" label={t('posts.fieldLastmod')} rules={[dateRule]}>
							<PostDateInput label={t('posts.fieldLastmod')} disabled={!editable} />
						</Form.Item>
						<Form.Item name="slug" label={t('posts.fieldSlug')}
							extra={editing && baseline && draft?.slug !== baseline.slug ? t('posts.identifierLinkChange') : undefined} rules={[
							{ required: true },
							{ pattern: /^[a-z0-9][a-z0-9-]{0,120}$/, message: t('posts.slugPattern') }
						]}>
							<Input />
						</Form.Item>
						<Form.Item name="draft" label={t('posts.fieldDraft')} valuePropName="checked">
							<Switch />
						</Form.Item>
						{taxonomyError ? (
							<Alert
								type="error"
								showIcon
								title={t('posts.taxonomyError')}
								action={
									<RetryButton size="small" onClick={loadTaxonomy} />
								}
							/>
						) : null}
						<Form.Item
							name="categories"
							label={t('posts.fieldCategories')}
							extra={missingCategories.length > 0 && t('workflow.missingCategories', { names: missingCategories.join(', ') })}
							rules={[
								{ required: true, type: 'array', message: t('posts.categoryRequired') },
								{
									validator: async (_, values?: string[]) => {
										if (values?.some((value) => !value.trim()))
											throw new Error(t('posts.categoryRequired'));
										if (restoredRevision && taxonomy && values) {
											const missing = missingRevisionCategories(values, taxonomy);
											if (missing.length) throw new Error(t('workflow.missingCategories', { names: missing.join(', ') }));
										}
									}
								}
							]}
						>
							<Select
								mode="multiple"
								showSearch={{
									filterOption: (input, option) =>
										`${option?.value ?? ''} ${option?.label ?? ''}`
											.toLowerCase()
											.includes(input.toLowerCase())
								}}
								allowClear
								loading={taxonomyLoading}
								placeholder={t('posts.categoriesPlaceholder')}
								options={categoryOptions}
							/>
						</Form.Item>
						<Form.Item
							name="tags"
							label={t('posts.fieldTags')}
							extra={restoredTags.length > 0 && t('workflow.restoredTags', { names: restoredTags.join(', ') })}
							rules={[
								{
									validator: async (_, values?: string[]) => {
										if (values?.some((value) => !value.trim()))
											throw new Error(t('posts.tagRequired'));
									}
								}
							]}
						>
							<Select
								mode="tags"
								showSearch={{
									filterOption: (input, option) =>
										String(option?.value ?? '')
											.toLowerCase()
											.includes(input.toLowerCase())
								}}
								allowClear
								loading={taxonomyLoading}
								options={(taxonomy?.tags ?? []).map((entry) => ({
									value: entry.name,
									label: entry.name
								}))}
							/>
						</Form.Item>
						<Form.Item name="description" label={t('posts.fieldDescription')}>
							<Input.TextArea rows={3} classNames={{ textarea: 'auto-grow-field' }} maxLength={500} />
						</Form.Item>
						<Form.Item name="cover" label={t('posts.fieldCover')}>
							<Input placeholder="https://…" />
						</Form.Item>
						<Form.Item name="coverAlt" label={t('posts.coverAlt')}>
							<Input />
						</Form.Item>
						<Form.Item name="coverSource" label={t('posts.coverSource')}>
							<Input />
						</Form.Item>
						<Form.Item name="coverSourceLink" label={t('posts.coverSourceLink')}>
							<Input />
						</Form.Item>
					</aside>
				</div>
			</Form>
		</div>
	);
}
