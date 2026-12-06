import ContentImpactAction from '../ContentImpactAction';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Typography, type TableRef } from 'antd';
import { useFeedback } from '../../../lib/ui/feedback';
import Icon from '../../../components/icons/Icon';
import { useContentScope } from '../../../components/ContentScopeProvider';
import DataTable from '../../../components/DataTable';
import { useTableRowMotion } from '../../../lib/ui/useTableRowMotion';
import { TablePanel } from '../../../components/Panel';
import { usePostWorkspaceHeader } from './PostWorkspaceTabs';
import PostSearchEmpty from './PostSearchEmpty';
import {
	importPostMedia,
	listPostMedia,
	postMediaURL,
	type PostMedia,
	type PostMediaList
} from '../../../lib/api/management';
import { useUnsavedGuard } from '../../../lib/editing/useUnsavedGuard';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { isTemporaryReadFailure } from '../../../lib/api/client';
import { t, type MessageKey } from '../../../lib/i18n/index';
import { RetryButton } from '../../../components/ActionButton';

function legacyPath(file: File): string | undefined {
	if (!file.webkitRelativePath) return undefined;
	const parts = file.webkitRelativePath.split('/').filter(Boolean);
	const wp = parts.findIndex(
		(part, index) => part === 'wp-content' && parts[index + 1] === 'uploads'
	);
	const uploads = parts.indexOf('uploads');
	const relative = wp >= 0 ? parts.slice(wp + 2) : uploads >= 0 ? parts.slice(uploads + 1) : parts;
	return `/wp-content/uploads/${relative.join('/')}`;
}

export default function PostMediaPage() {
	const scope = useContentScope();
	const target = scope.target;
	const feedback = useFeedback();
	const [data, setData] = useState<PostMediaList | null>(null);
	const [query, setQuery] = useState('');
	const filter = query.trim().toLowerCase();
	const table = useRef<TableRef>(null);
	const captureRows = useTableRowMotion(table, filter, scope.key);
	const [error, setError] = useState<MessageKey | null>(null);
	const [failures, setFailures] = useState<string[]>([]);
	const [loading, setLoading] = useState(false);
	const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
	const input = useRef<HTMLInputElement>(null);
	const folder = useRef<HTMLInputElement>(null);
	const requestEpoch = useRef(0);
	const scopeEpoch = useRef(0);
	const controller = useRef<AbortController | null>(null);
	const editable = !error && (scope.canEdit ?? data?.canEdit) === true && data?.canEdit === true;
	useUnsavedGuard(progress !== null);

	const load = useCallback(() => {
		if (!target) return;
		controller.current?.abort();
		const request = new AbortController();
		controller.current = request;
		const epoch = ++requestEpoch.current;
		setLoading(true);
		setError(null);
		listPostMedia(target, request.signal)
			.then((result) => {
				if (epoch !== requestEpoch.current) return;
				setData(result);
				setLoading(false);
			})
			.catch((err) => {
				if (epoch !== requestEpoch.current || request.signal.aborted) return;
				if (!isTemporaryReadFailure(err)) setData(null);
				setError(apiErrorKey(err) ?? 'error.generic');
				setLoading(false);
			});
	}, [target]);

	useEffect(() => {
		folder.current?.setAttribute('webkitdirectory', '');
		scopeEpoch.current++;
		setData(null);
		setQuery('');
		setFailures([]);
		setProgress(null);
		load();
		return () => {
			scopeEpoch.current++;
			requestEpoch.current++;
			controller.current?.abort();
		};
	}, [scope.key, load]);

	async function importFiles(files: File[]) {
		if (!target || !editable || progress || !files.length) return;
		const epoch = scopeEpoch.current;
		const failed: string[] = [];
		setFailures([]);
		setProgress({ done: 0, total: files.length });
		for (const [index, file] of files.entries()) {
			try {
				await importPostMedia(target, file, legacyPath(file));
			} catch {
				failed.push(file.webkitRelativePath || file.name);
			}
			if (epoch !== scopeEpoch.current) return;
			setProgress({ done: index + 1, total: files.length });
		}
		if (epoch !== scopeEpoch.current) return;
		setProgress(null);
		setFailures(failed);
		feedback.info(
			t('media.importResult', { success: files.length - failed.length, failed: failed.length })
		);
		load();
	}

	const actions = (
		<div className="control-group">
			<ContentImpactAction target={target} resource="posts" pendingChanges={progress !== null} />
			<Button
				icon={<Icon name="upload" size={16} />}
				disabled={!editable || progress !== null}
				onClick={() => input.current?.click()}
			>
				{t('media.importFiles')}
			</Button>
			<Button
				icon={<Icon name="folderUp" size={16} />}
				disabled={!editable || progress !== null}
				onClick={() => folder.current?.click()}
			>
				{t('media.importFolder')}
			</Button>
		</div>
	);
	function updateSearch(value: string, event?: Event) {
		captureRows(value.trim().toLowerCase(), event);
		setQuery(value);
	}

	const search = (
		<Input.Search
			aria-label={t('media.search')}
			placeholder={t('media.search')}
			value={query}
			onChange={(event) => updateSearch(event.target.value, event.nativeEvent)}
			allowClear
		/>
	);
	const { headerActive, tabs, pageRef } = usePostWorkspaceHeader('media', { actions, content: search });
	const items = (data?.items ?? []).filter((item) =>
		item.path.toLowerCase().includes(filter)
	);

	return (
		<div ref={pageRef} data-post-workspace={pageRef ? '' : undefined} className="page-stack page-stack--fill post-media-page">
			{!headerActive ? (
				<div className="control-group">
					{tabs}
					{search}
					{actions}
				</div>
			) : null}
			<input
				ref={input}
				type="file"
				multiple
				accept="image/jpeg,image/png,image/webp,image/gif"
				hidden
				onChange={(event) => {
					const files = Array.from(event.target.files ?? []);
					event.target.value = '';
					void importFiles(files);
				}}
			/>
			<input
				ref={folder}
				type="file"
				multiple
				accept="image/jpeg,image/png,image/webp,image/gif"
				hidden
				onChange={(event) => {
					const files = Array.from(event.target.files ?? []);
					event.target.value = '';
					void importFiles(files);
				}}
			/>
			{progress ? (
				<Typography.Text role="status">{t('media.importProgress', progress)}</Typography.Text>
			) : null}
			{error ? (
				<Alert
					type="error"
					showIcon
					title={t(error)}
					description={data !== null ? t('common.staleData') : undefined}
					action={<RetryButton onClick={load} />}
				/>
			) : null}
			{failures.length ? (
				<Alert
					type="warning"
					showIcon
					title={t('media.failed')}
					description={
						<ul>
							{failures.map((file) => (
								<li key={file}>{file}</li>
							))}
						</ul>
					}
				/>
			) : null}
			<TablePanel className="fill-height">
				<DataTable<PostMedia>
					className="post-media-table"
					tableRef={table}
					scrollLabel={t('posts.media')}
					scrollFade={false}
					rowKey="path"
					dataSource={items}
					loading={loading}
					pagination={false}
					locale={{ emptyText: error && data === null ? null : query.trim() ? (
						<PostSearchEmpty onClear={() => updateSearch('')} />
					) : t('media.empty') }}
					columns={[
						{
							title: t('media.preview'),
							width: 90,
							render: (_, item) =>
								target ? (
									<img
										className="post-media-thumbnail"
										src={postMediaURL(target, item.path)}
										alt=""
										loading="lazy"
									/>
								) : null
						},
						{
							title: t('media.path'),
							dataIndex: 'path',
							render: (path: string) => <code>{path}</code>
						},
						{
							title: t('media.size'),
							dataIndex: 'size',
							width: 130,
							render: (size: number) => `${(size / 1024).toFixed(1)} KiB`
						},
						{
							title: t('admin.actions'),
							width: 120,
							render: (_, item) => (
								<Button
									size="small"
									icon={<Icon name="copy" size={14} />}
									onClick={async () => {
										try {
											await navigator.clipboard.writeText(item.path);
											feedback.success(t('media.copied'));
										} catch {
											feedback.warning(t('media.copyFailed'));
										}
									}}
								>
									{t('media.copy')}
								</Button>
							)
						}
					]}
				/>
			</TablePanel>
		</div>
	);
}
