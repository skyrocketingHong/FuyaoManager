// Read generations and unknown-result handling adapted from robot-platform's
// libraries/platform-ui/lib/platformMaintenance.ts and
// modules/frontend-updates/ui/src/PlatformComponentsPage.tsx. Poll only
// original tasks.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError, currentAuthGeneration, isTemporaryReadFailure } from '../api/client';
import { loadSession, sessionSnapshot, subscribeSession } from '../session/index';
import { t } from '../i18n/index';
import { manageUpdates, readUpdates, type UpdateAction, type UpdateStatus } from '../api/updates';

export function useUpdateManager() {
	useSyncExternalStore(subscribeSession, sessionSnapshot);
	const generation = currentAuthGeneration();
	const sequence = useRef(0);
	const mutation = useRef(false);
	const mounted = useRef(false);
	const [state, setState] = useState<{
		generation: number;
		data: UpdateStatus | null;
		error: string;
		loading: boolean;
	}>({ generation, data: null, error: '', loading: true });
	const [busy, setBusy] = useState(false);
	const [note, setNote] = useState<{ type: 'success' | 'warning'; text: string } | null>(null);
	const current = useCallback(
		() => mounted.current && generation === currentAuthGeneration(),
		[generation]
	);
	const refresh = useCallback(
		async (signal?: AbortSignal) => {
			if (!current() || mutation.current) return null;
			const id = ++sequence.current;
			try {
				const data = await readUpdates(signal);
				if (!current() || id !== sequence.current) return null;
				setState({ generation, data, error: '', loading: false });
				return data;
			} catch (cause) {
				if (!current() || signal?.aborted || id !== sequence.current) return null;
				setState((previous) => ({
					...previous,
					generation,
					data: isTemporaryReadFailure(cause) ? previous.data : null,
					error: t('updates.readFailed'),
					loading: false
				}));
				if (cause instanceof ApiError && cause.status === 403) void loadSession();
				return null;
			}
		},
		[current, generation]
	);
	useEffect(() => {
		mounted.current = true;
		mutation.current = false;
		setBusy(false);
		setNote(null);
		setState({ generation, data: null, error: '', loading: true });
		const controller = new AbortController();
		// The updater checks GitHub when it starts and every five minutes; the
		// page only reads the catalog it keeps. A catalog that is still empty
		// once the first read landed (a fresh updater, or a channel just
		// switched) gets one check so the builds show without a click.
		void refresh(controller.signal).then(async (first) => {
			if (!first?.enabled || first.checking || first.updating || first.task?.status === 'recovery_required' ||
				first.lastCheck !== '' || mutation.current) return;
			// A newer read or a user action supersedes the initial catalog request.
			const request = ++sequence.current;
			try {
				const data = await manageUpdates({ action: 'check' });
				if (current() && request === sequence.current) setState({ generation, data, error: '', loading: false });
			} catch {
				// The reads keep reporting the updater's own last error.
			}
		});
		const timer = window.setInterval(() => void refresh(controller.signal), 3000);
		return () => {
			mounted.current = false;
			sequence.current++;
			controller.abort();
			window.clearInterval(timer);
		};
	}, [generation, refresh]);
	const run = async (action: UpdateAction) => {
		if (!current() || mutation.current) return false;
		const setting = ['channel', 'auto', 'pin', 'token'].includes(action.action);
		const checking = action.action === 'check' || action.action === 'check-caddy' || action.action === 'check-decorations';
		mutation.current = true;
		sequence.current++;
		setBusy(true);
		setNote(null);
		try {
			const data = await manageUpdates(action);
			if (!current()) return false;
			setState({ generation, data, error: '', loading: false });
			setNote({
				type: 'success',
				text: t(checking ? 'updates.checked' : setting ? 'common.saved' :
					data.task?.component === 'decorations' && data.task.status === 'succeeded'
						? 'updates.decorationsReload' : 'updates.accepted')
			});
			return true;
		} catch (cause) {
			if (current()) {
				const unknown =
					!checking && (!(cause instanceof ApiError) || cause.status >= 500);
				// Every switching action is admitted as a task whose outcome the
				// receipt decides; settings changes fail or succeed at once.
				const hasTask = !setting && !checking;
				setNote({
					type: 'warning',
					text: unknown
						? t(hasTask ? 'updates.unknown' : 'updates.unknownSettings')
						: cause instanceof ApiError
							? cause.detail || t('updates.actionFailed')
							: t('updates.actionFailed')
				});
				if (cause instanceof ApiError && cause.status === 403) void loadSession();
			}
			return false;
		} finally {
			if (current()) {
				mutation.current = false;
				setBusy(false);
				void refresh();
			}
		}
	};
	return {
		data: state.generation === generation ? state.data : null,
		error: state.error,
		loading: state.loading,
		fresh: state.generation === generation && !!state.data && !state.error,
		busy,
		note,
		refresh,
		run
	};
}
