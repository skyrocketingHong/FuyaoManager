/**
 * useUnsavedGuard: shared draft protection for editors — warns on browser
 * close/reload (beforeunload) and on in-app navigation away from the dirty
 * page (react-router blocker). Confirmation goes through the AntApp modal
 * so it inherits the current theme and locale.
 *
 * Signing out ends the page without a router navigation, so the guard also
 * joins the leave-guard registry (leaveGuard.ts): the account menu asks the
 * same question before the session is cleared, and the navigation that
 * follows a confirmed sign-out passes the blocker once.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useBlocker, type Location } from 'react-router-dom';
import { discardDraftOptions, useConfirmDialog } from '../ui/confirmation';
import { registerLeaveGuard } from './leaveGuard';

export function useUnsavedGuard(
	dirty: boolean,
	allowNavigation?: (current: Location, next: Location) => boolean
): void {
	const confirmDialog = useConfirmDialog();
	const proceedOnce = useRef(false);
	const askLeave = useCallback(() => confirmDialog(discardDraftOptions()), [confirmDialog]);

	useEffect(() => {
		if (!dirty) return;
		const handler = (event: BeforeUnloadEvent) => {
			event.preventDefault();
		};
		window.addEventListener('beforeunload', handler);
		return () => window.removeEventListener('beforeunload', handler);
	}, [dirty]);

	useEffect(() => {
		if (!dirty) return;
		return registerLeaveGuard({
			confirm: async () => {
				const confirmed = await askLeave();
				if (confirmed) proceedOnce.current = true;
				return confirmed;
			},
			revoke: () => {
				proceedOnce.current = false;
			}
		});
	}, [dirty, askLeave]);

	const blocker = useBlocker(({ currentLocation, nextLocation }) => {
		// The navigation that follows a confirmed sign-out passes once.
		if (proceedOnce.current) {
			proceedOnce.current = false;
			return false;
		}
		return dirty && !allowNavigation?.(currentLocation, nextLocation);
	});

	useEffect(() => {
		if (blocker.state !== 'blocked') return;
		let active = true;
		void askLeave().then((confirmed) => {
			if (!active) return;
			if (confirmed) blocker.proceed();
			else blocker.reset();
		});
		return () => { active = false; };
	}, [blocker, askLeave]);
}
