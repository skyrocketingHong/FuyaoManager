import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError, currentAuthGeneration, isTemporaryReadFailure } from '../api/client';
import { loadSession, sessionSnapshot, subscribeSession } from '../session/index';
import { apiErrorKey } from '../i18n/errors';
import type { MessageKey } from '../i18n/index';

function refreshDeniedRole(error: unknown) {
	if (error instanceof ApiError && error.status === 403 && error.code === 'forbidden')
		void loadSession();
}

// Reference UsersPage's request-generation guard, with account generation
// and cancellation added for the manager's cookie-session lifecycle.
export function useAdminQuery<T>(
	load: (signal: AbortSignal) => Promise<T>,
	{ retainOnError = false, enabled = true }: { retainOnError?: boolean; enabled?: boolean } = {}
) {
	useSyncExternalStore(subscribeSession, sessionSnapshot);
	const generation = currentAuthGeneration();
	const latestRevision = useRef(0);
	const [revision, setRevision] = useState(0);
	const [result, setResult] = useState<{
		load: typeof load;
		generation: number;
		revision: number;
		data: T | null;
		error: MessageKey | null;
		temporaryError?: boolean;
		loading: boolean;
	}>();
	useEffect(() => {
		if (!enabled) return;
		const controller = new AbortController();
		let active = true;
		const current = () => active && revision === latestRevision.current && generation === currentAuthGeneration();
		setResult((previous) => ({
			load,
			generation,
			revision,
			data: previous?.load === load && previous.generation === generation ? previous.data : null,
			error: null,
			loading: true
		}));
		void load(controller.signal)
			.then((data) => {
				if (current()) setResult({ load, generation, revision, data, error: null, loading: false });
			})
			.catch((error: unknown) => {
				if (!current()) return;
				const temporaryError = isTemporaryReadFailure(error);
				setResult((previous) => ({
					load,
					generation,
					revision,
					data: retainOnError && temporaryError && previous?.load === load &&
						previous.generation === generation ? previous.data : null,
					error: apiErrorKey(error) ?? 'error.generic',
					temporaryError,
					loading: false
				}));
				refreshDeniedRole(error);
			});
		return () => {
			active = false;
			controller.abort();
		};
	}, [load, generation, revision, retainOnError, enabled]);
	const current = result?.load === load && result.generation === generation;
	const reload = useCallback(() => {
		setResult((previous) => (previous ? { ...previous, loading: true } : previous));
		setRevision(++latestRevision.current);
	}, []);
	return {
		data: current ? result.data : null,
		error: current ? result.error : null,
		temporaryError: current && result.temporaryError === true,
		loading: !current || result.loading,
		reload
	};
}

export function useAdminBatches<T extends { total: number; pageSize: number }, Row>(
	identity: string,
	loadPage: (page: number, signal: AbortSignal) => Promise<T>,
	rowsOf: (data: T) => Row[],
	keyOf: (row: Row) => string,
	beforePageCommit?: (page: number, data: T) => void
) {
	useSyncExternalStore(subscribeSession, sessionSnapshot);
	const scope = `${currentAuthGeneration()}:${identity}`;
	const [cursor, setCursor] = useState({ scope: '', page: 1 });
	const page = cursor.scope === scope ? cursor.page : 1;
	const onPageCommit = useRef(beforePageCommit);
	onPageCommit.current = beforePageCommit;
	const load = useCallback((signal: AbortSignal) => loadPage(page, signal), [loadPage, page]);
	const query = useAdminQuery(load);
	const [cache, setCache] = useState<{ scope: string; page: number; data: T; rows: Row[] }>();
	useEffect(() => {
		setCursor((previous) => previous.scope === scope ? previous : { scope, page: 1 });
		setCache((previous) => previous?.scope === scope ? previous : undefined);
	}, [scope]);
	useEffect(() => {
		if (query.error && !query.temporaryError) {
			setCache((previous) => previous?.scope === scope ? undefined : previous);
			return;
		}
		if (!query.data) return;
		const data = query.data;
		onPageCommit.current?.(page, data);
		setCache((previous) => {
			const incoming = rowsOf(data);
			if (page === 1 || previous?.scope !== scope) return { scope, page, data, rows: incoming };
			const seen = new Set(previous.rows.map(keyOf));
			return { scope, page, data, rows: [...previous.rows, ...incoming.filter((row) => !seen.has(keyOf(row)))] };
		});
	}, [query.data, query.error, query.temporaryError, scope, page, rowsOf, keyOf]);
	const current = cache?.scope === scope && (!query.error || query.temporaryError) ? cache : undefined;
	const hasMore = Boolean(current && current.page * current.data.pageSize < current.data.total);
	const loadMore = () => {
		if (!current || !hasMore || query.loading || query.error) return;
		setCursor({ scope, page: current.page + 1 });
	};
	const reload = useCallback(() => {
		setCursor((previous) =>
			previous.scope === scope && previous.page !== 1 ? { scope, page: 1 } : previous
		);
		query.reload();
	}, [scope, query.reload]);
	return {
		data: current?.data ?? null,
		rows: current?.rows ?? [],
		loading: query.loading,
		loadingMore: page > 1 && !query.error && (query.loading || (current !== undefined && current.page < page)),
		error: query.error,
		hasMore,
		loadMore,
		reload,
		retry: query.reload
	};
}

export type RunAdminMutation = <T>(
	task: () => Promise<T>,
	after?: (value: T) => void | Promise<void>
) => Promise<boolean>;
export function useAdminMutation() {
	useSyncExternalStore(subscribeSession, sessionSnapshot);
	const generation = currentAuthGeneration();
	const epoch = useRef(0);
	const pending = useRef(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<MessageKey | null>(null);
	useEffect(() => {
		epoch.current++;
		pending.current = false;
		setBusy(false);
		setError(null);
		return () => {
			epoch.current++;
		};
	}, [generation]);
	const run: RunAdminMutation = async (task, after) => {
		if (pending.current) return false;
		pending.current = true;
		setBusy(true);
		setError(null);
		const mine = epoch.current;
		const current = () => mine === epoch.current && generation === currentAuthGeneration();
		try {
			const value = await task();
			if (!current()) return false;
			await after?.(value);
			return true;
		} catch (cause) {
			if (current()) {
				setError(apiErrorKey(cause) ?? 'error.generic');
				refreshDeniedRole(cause);
			}
			return false;
		} finally {
			if (current()) {
				pending.current = false;
				setBusy(false);
			}
		}
	};
	return { run, busy, error, clearError: () => setError(null) };
}
