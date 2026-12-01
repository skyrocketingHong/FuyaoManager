// Adapted from robot-platform/frontend/components/platform/sidebar/sidebarMode.ts.
import { useSyncExternalStore } from 'react';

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
