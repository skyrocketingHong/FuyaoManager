import { useCallback, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Typography } from 'antd';
import { RefreshButton, RetryButton } from '../../../../components/ActionButton';
import DataTable from '../../../../components/DataTable';
import PageLoading from '../../../../components/PageLoading';
import { usePageHeader } from '../../../../components/PageHeader';
import { TablePanel } from '../../../../components/Panel';
import StatusTag from '../../../../components/StatusTag';
import { timeText } from '../../../../lib/admin/presentation';
import { useAdminQuery } from '../../../../lib/admin/requests';
import { parseContentTarget } from '../../../../lib/api/content-workflow';
import { artifactLabel, deploymentPending } from '../../../../lib/api/delivery';
import { canEditSite, listBuilds, type BuildTask, type Site } from '../../../../lib/api/management';
import { t } from '../../../../lib/i18n/index';
import { usePageQuery } from '../../../../lib/navigation/query';
import { siteWorkspace } from '../../../../lib/navigation/workspace';
import BuildFailureDetail from '../delivery/BuildFailureDetail';
import DeployThemeButton from '../delivery/DeployThemeButton';

type DeploymentTask = BuildTask & { deploymentStatus: NonNullable<BuildTask['deploymentStatus']> };

export default function DeploymentTasksPage({ site }: { site: Site }) {
	const { siteId } = site;
	const navigate = useNavigate();
	const [params, setParams] = usePageQuery();
	const target = parseContentTarget(params);
	const focus = params.get('task');
	const load = useCallback(async () => (await listBuilds(siteId))
		.filter((build): build is DeploymentTask => build.siteId === siteId && !!build.deploymentStatus), [siteId]);
	const { data, error, loading, reload } = useAdminQuery(load, { retainOnError: true });
	const workspace = siteWorkspace(site);
	const pending = data?.some(deploymentPending);
	useEffect(() => {
		if (!pending || loading) return;
		const timer = window.setTimeout(reload, 3000);
		return () => window.clearTimeout(timer);
	}, [pending, loading, reload]);
	useEffect(() => {
		if (error === 'error.unauthenticated') navigate('/login');
	}, [error, navigate]);

	const actions = (
		<div className="control-group">
			<RefreshButton loading={loading} onClick={reload} />
			{focus && <Button onClick={() => setParams({ tab: 'tasks', task: null })}>{t('delivery.allTasks')}</Button>}
			{target && canEditSite(site) && workspace.buildable && workspace.deployable && (
				<DeployThemeButton key={siteId} siteId={siteId} contentTarget={target} />
			)}
		</div>
	);
	const headerActive = usePageHeader({ actions });
	const visible = data?.filter((task) => !focus || task.id === focus);
	const base = `/sites/${encodeURIComponent(siteId)}/releases`;
	return (
		<div className="page-stack page-stack--fill">
			{!headerActive && actions}
			{target === null && <Alert type="error" showIcon title={t('delivery.invalidTarget')} />}
			{error && <Alert type="error" showIcon title={t(error)} description={data && t('common.staleData')}
				action={<RetryButton onClick={reload} />} />}
			{!data && loading && <PageLoading spec="page" label={t('common.loading')} />}
			{visible && <TablePanel className="fill-height">
				{visible.length === 0 ? <p>{t(focus ? 'delivery.taskNotFound' : 'delivery.noTasks')}</p> : (
					<DataTable<DeploymentTask>
						scrollLabel={t('delivery.tasks')}
						rowKey="id"
						dataSource={visible}
						pagination={false}
						columns={[
							{ title: t('delivery.task'), dataIndex: 'id', render: (id: string) => (
								<Typography.Text code copyable={{ text: id }} title={id}>{id.slice(0, 8)}</Typography.Text>
							) },
							{ title: t('releases.themeColumn'), render: (_, task) => artifactLabel(task) },
							{ title: t('admin.createdAt'), dataIndex: 'createdAt', render: timeText },
							{ title: t('builds.status'), dataIndex: 'deploymentStatus', render: (status: DeploymentTask['deploymentStatus']) => (
								<StatusTag kind={status === 'live' ? 'success' : status === 'failed' ? 'danger' : status === 'interrupted' ? 'warning' : 'info'}>
									{t(`delivery.${status}`)}
								</StatusTag>
							) },
							{ title: t('admin.actions'), render: (_, task) => (
								<div>
									{task.failure && <BuildFailureDetail failure={task.failure} />}
									<div className="control-group">
										<Link to={`${base}?${new URLSearchParams({ tab: 'builds', buildId: task.id })}`}>{t('delivery.openBuild')}</Link>
										{task.deploymentReleaseId && (
											<Link to={`${base}?${new URLSearchParams({ tab: 'releases', releaseId: task.deploymentReleaseId })}`}>{t('delivery.openRelease')}</Link>
										)}
									</div>
								</div>
							) }
						]}
					/>
				)}
			</TablePanel>}
		</div>
	);
}
