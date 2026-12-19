import { InlineMeta } from '../../components/Metadata';
import { queryValue, usePageQuery } from '../../lib/navigation/query';
// Layout and component calls from robot-platform/modules/frontend-api-catalog/ui/src/ApiPage.tsx.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Collapse, ConfigProvider, Empty, Input, Select } from 'antd';
import Icon from '../../components/icons/Icon';
import ApiOperationDetail from './ApiOperationDetail';
import { RefreshButton, RetryButton } from '../../components/ActionButton';
import { Tag } from '../../components/Widgets';
import PageLoading from '../../components/PageLoading';
import { usePageHeader } from '../../components/PageHeader';
import { api, currentAuthGeneration } from '../../lib/api/client';
import { useAdminQuery } from '../../lib/admin/requests';
import { t } from '../../lib/i18n/index';
import { useDisclosureMotion } from '../../lib/ui/useDisclosureMotion';
import {
	apiGroup,
	apiVersionLabel,
	filterApiOperations,
	parseApiCatalog,
	type ApiOperation
} from '../../lib/apiCatalog';
import './api.css';

const collapseTheme = { token: { motion: false } };

export default function ApiPage() {
	const load = useCallback(
		async (signal: AbortSignal) =>
			parseApiCatalog((await api<unknown>('GET', '/api/v1/openapi', { signal })).data),
		[]
	);
	const result = useAdminQuery(load, { retainOnError: true });
	const catalog = result.data;
	const [url, setURL] = usePageQuery();
	const query = (queryValue(url, 'q') ?? '').slice(0, 128);
	const group = queryValue(url, 'group') ?? '';
	const method = queryValue(url, 'method') ?? '';
	const expanded = queryValue(url, 'operation');
	const disclosureScope = JSON.stringify([currentAuthGeneration(), query, group, method]);
	const disclosure = useDisclosureMotion(disclosureScope);
	const requestedOperation = useRef<{ scope: string; key: string | null }>(undefined);
	useLayoutEffect(() => { requestedOperation.current = undefined; }, [disclosureScope, expanded]);
	const [copied, setCopied] = useState<Record<string, boolean>>({});
	const [copyError, setCopyError] = useState<{ operationId: string; text: string } | null>(null);
	const [copyStatus, setCopyStatus] = useState('');
	const copyTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
	const downloads = useRef(new Map<string, ReturnType<typeof setTimeout>>());
	const alive = useRef(true);
	const copyGeneration = useRef(0);
	useEffect(() => {
		alive.current = true;
		const timers = copyTimers.current;
		const blobs = downloads.current;
		return () => {
			alive.current = false;
			timers.forEach(clearTimeout);
			timers.clear();
			blobs.forEach((timer, url) => {
				clearTimeout(timer);
				URL.revokeObjectURL(url);
			});
			blobs.clear();
		};
	}, []);
	const operations = useMemo(
		() => filterApiOperations(catalog?.operations ?? [], query, group, method),
		[catalog, query, group, method]
	);
	const groups = useMemo(
		() => [
			...new Map(
				(catalog?.operations ?? []).map((operation) => {
					const value = apiGroup(operation);
					return [value.id, { value: value.id, label: value.name }];
				})
			).values()
		],
		[catalog]
	);
	const methods = useMemo(
		() => [...new Set((catalog?.operations ?? []).map((operation) => operation.method))].sort(),
		[catalog]
	);
	function resetFilters() {
		setURL({ q: null, group: null, method: null, operation: null });
	}

	function toggleOperation(keys: string[]) {
		const target = keys.at(-1) ?? expanded;
		if (!target) return;
		const requested = requestedOperation.current;
		const current = requested?.scope === disclosureScope ? requested.key : expanded;
		const next = { scope: disclosureScope, key: current === target ? null : target };
		requestedOperation.current = next;
		disclosure.change((synchronous) => {
			if (requestedOperation.current !== next) return;
			requestedOperation.current = undefined;
			return setURL({ operation: next.key }, false, synchronous);
		});
	}
	function downloadContract() {
		if (!catalog) return;
		const url = URL.createObjectURL(
			new Blob([catalog.source], { type: 'application/json;charset=utf-8' })
		);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = 'fuyao-manager-openapi.json';
		anchor.click();
		downloads.current.set(
			url,
			setTimeout(() => {
				URL.revokeObjectURL(url);
				downloads.current.delete(url);
			}, 1000)
		);
	}
	async function copyPath(operation: ApiOperation) {
		const generation = ++copyGeneration.current;
		const previous = copyTimers.current.get(operation.id);
		if (previous) clearTimeout(previous);
		setCopied((current) => ({ ...current, [operation.id]: false }));
		setCopyStatus('');
		try {
			await navigator.clipboard.writeText(operation.path);
			if (!alive.current || generation !== copyGeneration.current) return;
			setCopied((current) => ({ ...current, [operation.id]: true }));
			setCopyError(null);
			setCopyStatus(t('api.copied'));
			copyTimers.current.set(
				operation.id,
				setTimeout(() => {
					setCopied((current) => ({ ...current, [operation.id]: false }));
					copyTimers.current.delete(operation.id);
				}, 2000)
			);
		} catch {
			if (!alive.current || generation !== copyGeneration.current) return;
			// The visible role=alert region announces failures; the sr-only
			// status stays reserved for success so errors are not announced twice.
			setCopyError({ operationId: operation.id, text: t('api.copyError') });
			setCopyStatus('');
		}
	}
	const hasFilter = Boolean(query || group || method);
	const searchInput = (
		<Input
			aria-label={t('api.search')}
			placeholder={t('api.searchPlaceholder')}
			value={query}
			allowClear
			onChange={(event) => setURL({ q: event.target.value }, true)}
		/>
	);
	const filterControls = (
		<>
			<Select
				aria-label={t('api.group')}
				showSearch={{ optionFilterProp: 'label' }}
				value={group}
				options={[{ value: '', label: t('api.allGroups') }, ...groups]}
				onChange={(value) => setURL({ group: value })}
			/>
			<Select
				aria-label={t('api.method')}
				value={method}
				options={[
					{ value: '', label: t('api.allMethods') },
					...methods.map((value) => ({ value, label: value }))
				]}
				onChange={(value) => setURL({ method: value })}
			/>
			<Button onClick={resetFilters} disabled={!hasFilter}>
				{t('api.clear')}
			</Button>
		</>
	);
	const filters = <div className="topbar-api-content">{searchInput}{filterControls}</div>;
	const actions = (
		<div className="control-group">
			<RefreshButton onClick={result.reload} loading={result.loading} />
			<Button onClick={downloadContract} disabled={!catalog}>{t('api.download')}</Button>
		</div>
	);
	// The catalog summary sits in the top bar beside the filters, so the list
	// starts right under the bar instead of below a caption row.
	const summary = catalog && (
		<span className="api-catalog-meta">
			<span className="text-caption subtle" role="status">
				{t('api.count', { total: catalog.operations.length, shown: operations.length })}
			</span>
			<InlineMeta className="text-caption subtle" items={[
				<>{t('api.contractVersion')} <code>{catalog.version}</code></>,
				<>OpenAPI <code>{catalog.openapi}</code></>
			]} />
		</span>
	);
	const header = usePageHeader({ leading: summary, content: filters, actions });

	return (
		<div className="page-stack api-catalog" {...disclosure.input}>
			<span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{copyStatus}</span>
			{!header && <div className="table-panel-header">{summary}{filters}{actions}</div>}
			{result.error && (
				<Alert
					type="error"
					showIcon
					title={t(result.error)}
					description={catalog && t('common.staleData')}
					action={<RetryButton onClick={result.reload} />}
				/>
			)}
			{result.loading && !catalog && <PageLoading label={t('api.loading')} />}
			{catalog && (operations.length === 0 ? (
				<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('api.empty')} />
			) : (
				<ConfigProvider theme={collapseTheme}>
					<Collapse
						size="small"
						className="api-operations"
						classNames={{ header: 'api-operation-trigger', title: 'api-operation-title' }}
						expandIcon={() => <Icon name="chevronRight" size={16} className="api-operation-chevron" />}
						activeKey={expanded ? [expanded] : []}
						onChange={toggleOperation}
						destroyOnHidden
						items={operations.map((operation) => ({
							key: operation.id,
							label: (
								<span className="api-operation-label">
									<Tag className="api-method" tone={methodTones[operation.method] ?? 'neutral'}>{operation.method}</Tag>
									<span className="api-operation-text">
										<code className="api-path">{operation.path}</code>
										{operation.summary && <span className="text-caption subtle">{operation.summary}</span>}
									</span>
									<span className="api-operation-metadata text-caption subtle">
										<span>{apiGroup(operation).name}</span>
										<code>{apiVersionLabel(operation)}</code>
									</span>
								</span>
							),
							children: (
								<ApiOperationDetail
									operation={operation}
									catalog={catalog}
									copied={copied[operation.id] === true}
									copyError={copyError?.operationId === operation.id ? copyError.text : undefined}
									onCopyPath={() => void copyPath(operation)}
								/>
							)
						}))}
					/>
				</ConfigProvider>
			))}
		</div>
	);
}

const methodTones: Record<string, 'success' | 'info' | 'warning' | 'danger'> = {
	GET: 'success',
	POST: 'info',
	PUT: 'warning',
	PATCH: 'warning',
	DELETE: 'danger'
};
