import { Link } from 'react-router-dom';
import { useState } from 'react';
import { Alert, Button, Empty, Input, Segmented, Select, Typography } from 'antd';
import { api, currentAuthGeneration } from '../../lib/api/client';
import type { components } from '../../lib/api/schema';
import { useAdminMutation, useAdminQuery } from '../../lib/admin/requests';
import { timeText } from '../../lib/admin/presentation';
import { usePageQuery } from '../../lib/navigation/query';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';
import { discardDraftOptions, useConfirmDialog } from '../../lib/ui/confirmation';
import { useFeedback } from '../../lib/ui/feedback';
import { t } from '../../lib/i18n';
import { ActionButton, RefreshButton, RetryButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { DialogTitle, usePageHeader } from 'manager-ui/forms';
import { InlineMeta, PageLoading, StatusTag } from 'manager-ui/indicators';
import { AppFields, editableObject } from './AppFields';
import './caddy-apps.css';

type Apps = components['schemas']['CaddyApps'];
const endpoint = '/api/v1/admin/caddy/apps';
const load = (signal: AbortSignal) => api<Apps>('GET', endpoint, { signal });

export default function CaddyAppsPage() {
	const [params] = usePageQuery();
	return <Editor key={currentAuthGeneration() + '/' + (params.get('app') ?? '')} />;
}

function Editor() {
	const query = useAdminQuery(load);
	const [params, setParams] = usePageQuery();
	const [draft, setDraft] = useState<string>();
	const [review, setReview] = useState<Apps>();
	const [raw, setRaw] = useState(false);
	const mutation = useAdminMutation();
	const confirm = useConfirmDialog(currentAuthGeneration());
	const feedback = useFeedback();
	const { data, etag } = query.data ?? {};
	const section = data?.sections.find((s) => s.name === params.get('app')) ?? data?.sections[0];
	const pending = query.loading || mutation.busy;
	const json = draft ?? section?.json ?? '{}';
	const dirty = !!section && json !== section.json;
	const values = editableObject(json);
	const effective = editableObject(section?.effective ?? '{}');
	const preview = review?.sections.find((item) => item.name === section?.name);
	useUnsavedGuard(dirty || mutation.busy);

	function edit(value?: string) {
		setDraft(value);
		setReview(undefined);
		mutation.clearError();
	}
	async function refresh() {
		if (dirty && !(await confirm(discardDraftOptions()))) return;
		edit();
		query.reload();
	}
	async function validate() {
		if (!section || !etag || !dirty || pending) return;
		setReview(undefined);
		const body = { name: section.name, json };
		await mutation.run(
			() => api<Apps>('POST', endpoint + '/validate', { etag, body }),
			(response) => {
				if (response.etag === etag && response.data.preview) setReview(response.data);
			}
		);
	}
	async function apply() {
		if (!review?.preview || !section || !etag || pending || !data?.durable) return;
		const body = { name: section.name, json, preview: review.preview };
		if (
			!(await confirm({
				title: <DialogTitle title={t('apps.apply')} subject={section.name} />,
				content: t('apps.consequence'),
				okText: t('apps.apply'),
				cancelText: t('common.cancel'),
				okButtonProps: { danger: true }
			}))
		)
			return;
		setReview(undefined);
		await mutation.run(
			async () => {
				const response = await api<Apps>('PUT', endpoint, { etag, body });
				if (!response.etag || response.etag === etag || response.data.lastApplied !== body.preview)
					throw new Error();
			},
			() => {
				edit();
				feedback.success(t('apps.applied'));
				query.reload();
			}
		);
	}

	const actions = (
		<div className="control-group">
			<Link to="/updates">{t('updates.caddyVersions')}</Link>
			<RefreshButton disabled={pending} onClick={() => void refresh()} />
			{section && (
				<ActionButton
					type="primary"
					loading={mutation.busy}
					disabled={pending || !dirty || !etag}
					disabledReason={preview && !data?.durable ? t('apps.persistence') : undefined}
					onClick={() => void (preview ? apply() : validate())}
				>
					{t(preview ? 'apps.apply' : 'caddy.validate')}
				</ActionButton>
			)}
		</div>
	);
	const content = section && (
		<Select
			aria-label={t('apps.app')}
			value={section.name}
			disabled={pending}
			options={data?.sections.map(({ name }) => ({ label: name, value: name }))}
			onChange={(app) => setParams({ app })}
		/>
	);
	const header = usePageHeader({ actions, content });
	if (!data && query.loading) return <PageLoading />;
	if (query.error)
		return (
			<Alert
				type="error"
				showIcon
				title={t(query.error)}
				action={<RetryButton onClick={query.reload} />}
			/>
		);
	if (!section || !data) return <Empty description={t('apps.empty')} />;
	return (
		<div className="page-stack">
			{!header && (
				<div className="table-panel-header">
					{content}
					{actions}
				</div>
			)}
			{!data.durable && <Alert type="warning" showIcon title={t('apps.persistence')} />}
			{mutation.error && (
				<Alert type="error" showIcon title={t(mutation.error)} description={t('apps.recheck')} />
			)}
			<div className="caddy-app-columns">
				<Panel flush={false}
					title={<code>apps/{section.name}</code>}
					tags={
						dirty && (
							<StatusTag kind={preview ? 'success' : 'warning'}>
								{t(preview ? 'caddy.validated' : 'apps.draft')}
							</StatusTag>
						)
					}
					actions={
						<Segmented
							aria-label={t('apps.mode')}
							value={raw || !values || !effective ? 'json' : 'form'}
							options={[
								{ label: t('apps.fields'), value: 'form', disabled: !values || !effective },
								{ label: 'JSON', value: 'json' }
							]}
							onChange={(value) => setRaw(value === 'json')}
						/>
					}
				>
					<div className="page-stack">
						<span className="subtle">{t('apps.hint')}</span>
						{raw || !values || !effective ? (
							<Input.TextArea
								aria-label={t('apps.override')}
								className="caddy-json"
								spellCheck={false}
								autoSize={{ minRows: 8, maxRows: 28 }}
								value={json}
								disabled={pending}
								onChange={(event) => edit(event.target.value)}
							/>
						) : (
							<AppFields
								schema={section.schema}
								values={values}
								baseline={effective}
								disabled={pending}
								onChange={(next) => edit(JSON.stringify(next, null, 2))}
							/>
						)}
						<div className="control-group">
							{dirty && (
								<Button disabled={pending} onClick={() => edit()}>
									{t('apps.reset')}
								</Button>
							)}
							{section.previous && (
								<Button disabled={pending} onClick={() => edit(section.previous)}>
									{t('apps.previous')}
								</Button>
							)}
							{section.json !== '{}' && (
								<Button disabled={pending} onClick={() => edit('{}')}>
									{t('apps.clear')}
								</Button>
							)}
						</div>
						<details>
							<summary>{t('apps.schema')}</summary>
							<pre className="caddy-json">{JSON.stringify(section.schema, null, 2)}</pre>
						</details>
					</div>
				</Panel>
				<Panel flush={false}
					title={t('apps.live')}
					tags={data.appliedAt && <span className="subtle">{timeText(data.appliedAt)}</span>}
				>
					<pre className="caddy-json">{section.effective}</pre>
					{preview && (
						<>
							<h3>{t('apps.proposed')}</h3>
							<pre className="caddy-json caddy-json-proposed">{preview.effective}</pre>
						</>
					)}
					{data.lastApplied && (
						<InlineMeta
							separator="space"
							items={[
								t('apps.receipt'),
								<Typography.Text code copyable>
									{data.lastApplied}
								</Typography.Text>
							]}
						/>
					)}
				</Panel>
			</div>
		</div>
	);
}
