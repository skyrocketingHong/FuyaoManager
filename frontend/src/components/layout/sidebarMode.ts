// Adapted from robot-platform/frontend/components/platform/sidebar/sidebarMode.ts.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { pageTransitionSupported } from '../../lib/navigation/pageTransition';

export type SidebarMode = 'expanded' | 'icons';

export const sidebarModeStorageKey = 'fuyao-manager-sidebar:v1';
export const narrowSidebarViewport = '(max-width: 991px)';

function subscribeViewport(notify: () => void) {
	const media = window.matchMedia(narrowSidebarViewport);
	media.addEventListener('change', notify);
	return () => media.removeEventListener('change', notify);
}

const isNarrow = () => window.matchMedia(narrowSidebarViewport).matches;

export function useNarrowSidebar() {
	return useSyncExternalStore(subscribeViewport, isNarrow, () => true);
}

export function readSidebarMode(): SidebarMode {
	try {
		const saved = localStorage.getItem(sidebarModeStorageKey);
		if (saved === 'icons' || saved === 'hidden') return 'icons';
	} catch {
		/* The sidebar can still be changed for this browser session. */
	}
	return 'expanded';
}

export function writeSidebarMode(mode: SidebarMode): void {
	try {
		localStorage.setItem(sidebarModeStorageKey, mode);
	} catch {
		/* The current mode remains usable without persistent storage. */
	}
}

export function useDesktopSidebarMode() {
	const [mode, setMode] = useState(readSidebarMode);
	const pending = useRef<SidebarMode | undefined>(undefined);
	const transition = useRef<ViewTransition | undefined>(undefined);
	const revision = useRef(0);

	useEffect(() => {
		const skip = () => transition.current?.skipTransition();
		window.addEventListener('resize', skip);
		return () => {
			revision.current++;
			window.removeEventListener('resize', skip);
			skip();
		};
	}, []);

	function toggle(keyboard: boolean) {
		const next = (pending.current ?? mode) === 'expanded' ? 'icons' : 'expanded';
		pending.current = next;
		writeSidebarMode(next);
		const requested = ++revision.current;
		const update = () => {
			if (requested !== revision.current) return;
			pending.current = undefined;
			setMode(next);
		};
		if (transition.current || !pageTransitionSupported() ||
			!globalThis.CSS?.supports('selector(:active-view-transition-type(sidebar-mode))')) {
			transition.current?.skipTransition();
			update();
			return;
		}
		const types = keyboard ? ['sidebar-mode', 'sidebar-mode-keyboard'] : ['sidebar-mode'];
		const active = document.startViewTransition({ update: () => flushSync(update), types });
		transition.current = active;
		const done = () => {
			if (transition.current === active) transition.current = undefined;
		};
		void active.finished.then(done, done);
	}

	return { mode, toggle };
}
