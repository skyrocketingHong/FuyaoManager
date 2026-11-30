// Adapted from robot-platform/frontend/components/platform/sidebar/sidebarMode.ts.
export type SidebarMode = 'expanded' | 'icons';

export const sidebarModeStorageKey = 'fuyao-manager-sidebar:v1';
export const narrowSidebarViewport = '(max-width: 991px)';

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
