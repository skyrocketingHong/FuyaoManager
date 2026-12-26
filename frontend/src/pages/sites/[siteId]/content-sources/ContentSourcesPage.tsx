import { useCallback, useEffect, useId, useMemo, useRef, useSyncExternalStore } from 'react';
import { Alert, Button, Form, Select } from 'antd';
import { discardDraftOptions, useConfirmDialog } from '../../../../lib/ui/confirmation';
import { allowSitePage } from '../../../../lib/navigation/workspace';
import { Link, useParams } from 'react-router-dom';
import { useCurrentSite } from '../../../../components/layout/SiteBoundary';
import { ActionButton, RefreshButton, RetryButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { usePageHeader } from 'manager-ui/forms';
import { useAdminMutation, useAdminQuery } from '../../../../lib/admin/requests';
import {
	getContentSources,
	putContentSources,
	contentResources,
	type ContentSources
} from '../../../../lib/api/content';
import { ApiError } from '../../../../lib/api/client';
import { EditableDoc } from '../../../../lib/editing/EditableDoc';
import { useUnsavedGuard } from '../../../../lib/editing/useUnsavedGuard';
import { t, type MessageKey } from '../../../../lib/i18n/index';
import { useFeedback } from '../../../../lib/ui/feedback';

export default function ContentSourcesPage() {
	const { siteId = '' } = useParams();
	return <ContentSourcesEditor key={siteId} siteId={siteId} />;
}
function ContentSourcesEditor({ siteId }: { siteId: string }) {
	const site = useCurrentSite();
	const feedback = useFeedback();
	const fieldId = useId();
	const confirmDialog = useConfirmDialog(siteId);
	const editor = useMemo(() => new EditableDoc<ContentSources>(), []);
	const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
	const revision = useRef(0);
	const load = useCallback((signal: AbortSignal) => getContentSources(siteId, signal), [siteId]);
	const query = useAdminQuery(load, { retainOnError: true });
	const mutation = useAdminMutation();
	useEffect(() => {
		if (query.data?.etag) {
			revision.current = query.data.data.revision;
			editor.load(query.data.data.sources, query.data.etag);
		}
	}, [query.data, editor]);
	const dirty = editor.isDirty();
	const editable = site?.role === 'owner' && !query.loading && !query.error;
	const values = query.error && !query.temporaryError ? null : state.draft ?? state.baseline;
	useUnsavedGuard(dirty || state.saving);
	function refresh() {
		const run = () => {
			mutation.clearError();
			query.reload();
		};
		if (dirty)
			void confirmDialog(discardDraftOptions()).then((confirmed) => {
				if (confirmed) run();
			});
		else run();
	}
	async function save() {
		if (!editable || mutation.busy) return;
		const snapshot = editor.beginSave();
		if (!snapshot) return;
		await mutation.run(
			async () => {
				try {
					return await putContentSources(
						siteId,
						{ sources: snapshot, revision: revision.current },
						state.etag
					);
				} catch (error) {
					editor.rejectSave(error instanceof ApiError && error.status === 412);
					throw error;
				}
			},
			(saved) => {
				if (!saved.etag) throw new Error('Missing content sources ETag');
				revision.current = saved.data.revision;
				editor.resolveSave(saved.data.sources, saved.etag);
				feedback.open({ id: 'content-sources', type: 'success', content: t('common.saved') });
			}
		);
	}
	async function syncConflict() {
		await mutation.run(
			() => getContentSources(siteId),
			(response) => {
				if (!response.etag) throw new Error('Missing content sources ETag');
				revision.current = response.data.revision;
				const merged = { ...response.data.sources };
				if (state.draft && state.baseline)
					for (const resource of contentResources) {
						if (state.draft[resource] !== state.baseline[resource])
							merged[resource] = state.draft[resource];
					}
				editor.syncAfterConflict(response.data.sources, response.etag);
				editor.setDraft(merged);
			}
		);
	}
	const actions = (
		<div className="control-group">
			<RefreshButton disabled={mutation.busy} loading={query.loading} onClick={refresh} />
			<ActionButton
				type="primary"
				aria-label={t('common.save')}
				aria-busy={mutation.busy}
				disabled={query.loading}
				disabledReason={
					site?.role !== 'owner' ? t('error.forbidden') : query.error ? t(query.error) :
						!dirty ? t('common.noChanges') : undefined
				}
				loading={mutation.busy}
				onClick={() => void save()}
			>
				{t('common.save')}
			</ActionButton>
		</div>
	);
	const header = usePageHeader({ actions });
	return (
		<div className="page-stack">
			{!header && <div className="table-panel-header">{actions}</div>}
			{query.error && (
				<Alert
					type={values ? 'warning' : 'error'}
					title={t(query.error)}
					description={values ? t('common.staleData') : undefined}
					showIcon
					action={<RetryButton onClick={refresh} />}
				/>
			)}
			{mutation.error && !state.conflict && (
				<Alert type="error" title={t(mutation.error)} showIcon />
			)}
			{state.conflict && (
				<Alert
					type="warning"
					title={t('posts.conflictTitle')}
					showIcon
					action={
						<div className="control-group">
							<Button disabled={mutation.busy} onClick={() => void syncConflict()}>
								{t('posts.conflictAction')}
							</Button>
							<Button danger disabled={mutation.busy} onClick={() => editor.discardLocal()}>
								{t('posts.discardLocal')}
							</Button>
						</div>
					}
				/>
			)}
			<Panel flush={false} title={t('nav.contentSources')} loading={!values && query.loading}>
				{values && (
					<Form layout="vertical" aria-label={t('nav.contentSources')}>
						<div className="form-grid">
						{contentResources.map((resource) => (
							<Form.Item key={resource} label={t(`nav.${resource}` as MessageKey)} htmlFor={`${fieldId}-${resource}`}>
								<Select
									id={`${fieldId}-${resource}`}
									value={values[resource]}
									disabled={!editable || mutation.busy}
									options={[
										{ value: 'platform', label: t('content.platform') },
										{ value: 'independent', label: t('content.independent') }
									]}
									onChange={(value) =>
										editor.mutate((current) => ({ ...current, [resource]: value }))
									}
								/>
							</Form.Item>
						))}
						</div>
					</Form>
				)}
			</Panel>
			{/* Saving only switches the source mapping; publishing stays a
				separate release action. Stated once, without alert weight. */}
			<div className="control-group">
				<span className="subtle">{t('content.sourcesSavedSeparately')}</span>
				{!dirty && !state.saving && !query.error && allowSitePage(site, 'site.releases') &&
					<Link to={`/sites/${encodeURIComponent(siteId)}/releases`}>{t('nav.releases')}</Link>}
			</div>
		</div>
	);
}
