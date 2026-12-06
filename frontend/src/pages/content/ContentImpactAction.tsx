import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Empty } from 'antd';
import AnchoredDrawer, { drawerButtonOrigin } from '../../components/AnchoredDrawer';
import type { DrawerMotionOrigin } from '../../components/useAnchoredDrawerMotion';
import PageLoading from '../../components/PageLoading';
import { RefreshButton, RetryButton } from '../../components/ActionButton';
import StatusTag from '../../components/StatusTag';
import { useAdminQuery } from '../../lib/admin/requests';
import { contentTargetSearch, getContentImpact } from '../../lib/api/content-workflow';
import type { ContentResource, ContentTarget } from '../../lib/api/content';
import { t } from '../../lib/i18n/index';
import { tabDestination } from '../../lib/navigation/query';

interface Props {
	target: ContentTarget;
	resource: ContentResource;
	postId?: string;
	pendingChanges?: boolean;
}

function ImpactList({ target, resource, postId, pendingChanges, active }: Props & { active: boolean }) {
	const load = useCallback((signal: AbortSignal) => getContentImpact(target, resource, postId, signal), [target, resource, postId]);
	const query = useAdminQuery(load, { enabled: active });
	if (query.error) return <Alert type="error" showIcon title={t(query.error)} action={<RetryButton onClick={query.reload} />} />;
	if (!query.data) return <PageLoading />;
	return (
		<div className="page-stack">
			{pendingChanges && <Alert type="info" showIcon title={t('workflow.pendingChanges')} />}
			<div className="control-group"><RefreshButton loading={query.loading} onClick={query.reload} /></div>
			{query.data.length === 0 && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('workflow.empty')} />}
			{query.data.map((site) => {
				const guard = !pendingChanges && contentTargetSearch(site, resource, postId);
				const base = `/sites/${encodeURIComponent(site.siteId)}`;
				const deployment = `${base}/releases`;
				return (
					<section key={site.siteId} className="page-stack" aria-label={site.name}>
						<div className="control-group">
							<Link to={base}>{site.name}</Link>
							<StatusTag kind={site.status === 'current' ? 'success' : site.status === 'changed' ? 'warning' : 'neutral'}>
								{t(`workflow.${site.status}`)}
							</StatusTag>
						</div>
						{site.releaseId && <p>{t('workflow.liveRelease')} <code>{site.releaseId}</code></p>}
						<div className="control-group">
							{guard && site.canPreview && <Link to={tabDestination(deployment, guard, 'builds')}>{t('workflow.buildPreview')}</Link>}
							{guard && site.canDeploy && <Link to={tabDestination(deployment, guard, 'tasks')}>{t('workflow.deployContent')}</Link>}
						</div>
					</section>
				);
			})}
		</div>
	);
}

export default function ContentImpactAction({ target, resource, postId, pendingChanges }: Omit<Props, 'target'> & { target?: ContentTarget }) {
	const [open, setOpen] = useState(false);
	const [origin, setOrigin] = useState<DrawerMotionOrigin>();
	return (
		<>
			<Button disabled={!target} onClick={(event) => {
				setOrigin(drawerButtonOrigin(event));
				setOpen(true);
			}}>{t('workflow.sites')}</Button>
			<AnchoredDrawer title={t('workflow.sites')} open={open && !!target} origin={target ? origin : undefined}
				onClose={() => setOpen(false)}
				afterOpenChange={(visible) => {
					if (visible) return;
					setOrigin(undefined);
					if (!target) setOpen(false);
				}}
				closable={{ 'aria-label': t('workflow.close') }}>
				{origin && target && <ImpactList target={target} resource={resource} postId={postId}
					pendingChanges={pendingChanges} active={open} />}
			</AnchoredDrawer>
		</>
	);
}
