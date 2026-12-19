import { OptionItem, OptionLabel } from '../../../components/Metadata';
import { useCallback, useState } from 'react';
import { Alert, Button, Empty, Select } from 'antd';
import AnchoredDrawer, { drawerButtonOrigin } from '../../../components/AnchoredDrawer';
import type { DrawerMotionOrigin } from '../../../components/useAnchoredDrawerMotion';
import PageLoading from '../../../components/PageLoading';
import { RetryButton } from '../../../components/ActionButton';
import type { ContentTarget } from '../../../lib/api/content';
import { getPostRevision, getPostRevisions } from '../../../lib/api/content-workflow';
import type { Post } from '../../../lib/api/management';
import { timeText } from '../../../lib/admin/presentation';
import { useAdminQuery } from '../../../lib/admin/requests';
import { t, type MessageKey } from '../../../lib/i18n/index';
import './post-history.css';

const fields = [
	['title', 'posts.fieldTitle'], ['slug', 'posts.fieldSlug'], ['date', 'posts.fieldDate'],
	['lastmod', 'posts.fieldLastmod'], ['draft', 'posts.fieldDraft'], ['category', 'taxonomy.categoryName'],
	['categories', 'posts.fieldCategories'], ['tags', 'posts.fieldTags'], ['description', 'posts.fieldDescription'],
	['cover', 'posts.fieldCover'], ['coverAlt', 'posts.coverAlt'], ['coverSource', 'posts.coverSource'],
	['coverSourceLink', 'posts.coverSourceLink'], ['body', 'posts.fieldBody']
] as const satisfies readonly (readonly [keyof Post, MessageKey])[];

function displayValue(value: Post[(typeof fields)[number][0]]) {
	if (typeof value === 'boolean') return t(value ? 'posts.draft' : 'workflow.included');
	if (Array.isArray(value)) return value.length ? value.join('\n') : t('workflow.emptyValue');
	return value || t('workflow.emptyValue');
}

interface Props {
	target: ContentTarget;
	post: Post;
	editable: boolean;
	dirty: boolean;
	busy: boolean;
	onRestore: (revision: Post) => void;
}

function RevisionComparison({ target, post, editable, dirty, busy, onRestore, revisionId, active }: Props & { revisionId: string; active: boolean }) {
	const postId = post.id ?? post.path;
	const load = useCallback((signal: AbortSignal) => getPostRevision(target, postId, revisionId, signal), [target, postId, revisionId]);
	const result = useAdminQuery(load, { enabled: active });
	if (result.error) return <Alert type="error" showIcon title={t(result.error)} action={<RetryButton onClick={result.reload} />} />;
	const revision = result.data;
	if (!revision) return <PageLoading />;
	const differences = fields.filter(([key]) => {
		const empty = key === 'categories' || key === 'tags' ? [] : '';
		return JSON.stringify(post[key] ?? empty) !== JSON.stringify(revision[key] ?? empty);
	});
	return (
		<>
			{differences.length === 0 ? <p>{t('workflow.sameRevision')}</p> : (
				<div className="page-stack">
					{differences.map(([key, label]) => (
						<section key={key} aria-label={t(label)}>
							<h3>{t(label)}</h3>
							<dl className="post-revision-values">
								<dt>{t('workflow.savedValue')}</dt><dd>{displayValue(post[key])}</dd>
								<dt>{t('workflow.revisionValue')}</dt><dd>{displayValue(revision[key])}</dd>
							</dl>
						</section>
					))}
				</div>
			)}
			{editable && differences.length > 0 && (
				<div>
					{dirty && <p>{t('workflow.restoreDirty')}</p>}
					<Button type="primary" disabled={dirty || busy} onClick={() => onRestore(revision)}>{t('workflow.restoreDraft')}</Button>
				</div>
			)}
		</>
	);
}

function Revisions(props: Props & { active: boolean }) {
	const { target, post, active } = props;
	const postId = post.id ?? post.path;
	const load = useCallback((signal: AbortSignal) => getPostRevisions(target, postId, signal), [target, postId]);
	const query = useAdminQuery(load, { enabled: active });
	const [selected, setSelected] = useState('');
	if (query.error) return <Alert type="error" showIcon title={t(query.error)} action={<RetryButton onClick={query.reload} />} />;
	if (!query.data) return <PageLoading />;
	if (!query.data.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('workflow.noHistory')} />;
	const revision = query.data.find((item) => item.id === selected) ?? query.data[0];
	const revisionId = revision.id;
	return (
		<div className="page-stack">
			<Select aria-label={t('workflow.revision')} value={revisionId} onChange={setSelected}
				style={{ width: '100%' }}
				options={query.data.map((item) => ({ value: item.id, label: `${item.title} ${timeText(item.createdAt)}`, item }))}
				optionRender={({ data: { item } }) => <OptionItem primary={item.title} secondary={timeText(item.createdAt)} />}
				labelRender={() => <OptionLabel primary={revision.title} secondary={timeText(revision.createdAt)} />} />
			<RevisionComparison {...props} revisionId={revisionId} />
		</div>
	);
}

export default function PostRevisionHistoryAction(props: Props) {
	const [open, setOpen] = useState(false);
	const [origin, setOrigin] = useState<DrawerMotionOrigin>();
	return (
		<>
			<Button onClick={(event) => {
				setOrigin(drawerButtonOrigin(event));
				setOpen(true);
			}}>{t('workflow.history')}</Button>
			<AnchoredDrawer title={t('workflow.history')} open={open} origin={origin}
				onClose={() => setOpen(false)} size="large"
				afterOpenChange={(visible) => { if (!visible) setOrigin(undefined); }}
				closable={{ 'aria-label': t('workflow.close') }}>
				{origin && <Revisions {...props} active={open}
					onRestore={(post) => { if (open) { props.onRestore(post); setOpen(false); } }} />}
			</AnchoredDrawer>
		</>
	);
}
