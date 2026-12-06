import { useCallback } from 'react';
import { currentAuthGeneration } from '../../../lib/api/client';
import { pageTransitionSupported, usePairedPageTransition } from '../../../lib/navigation/pageTransition';

let handoff: { path: string; title: string; generation: number } | undefined;
let handoffTimeout: ReturnType<typeof setTimeout> | undefined;

export function preparePostTitleTransition(path: string, title: string): boolean {
	clearTimeout(handoffTimeout);
	handoff = undefined;
	if (!pageTransitionSupported(true)) return false;
	handoff = { path, title, generation: currentAuthGeneration() };
	handoffTimeout = setTimeout(() => { handoff = undefined; }, 1500);
	return true;
}

/** Supplies the already-visible title while the editor independently loads its draft. */
export function initialPostTitle(path: string): string | undefined {
	if (handoff?.path !== path || handoff.generation !== currentAuthGeneration()) return;
	return handoff.title;
}

export function isVisiblePostTitleTarget(element: HTMLElement): boolean {
	const bounds = element.getBoundingClientRect();
	const viewport = element.closest('.shell-content, .topbar-main')?.getBoundingClientRect();
	return bounds.width > 0 && bounds.height > 0 &&
		(!viewport || (bounds.right > viewport.left && bounds.left < viewport.right &&
			bounds.bottom > viewport.top && bounds.top < viewport.bottom));
}

export function usePostTitleTransition(listPath: string, editorPath: string, enabled = true) {
	const active = usePairedPageTransition(listPath, editorPath) && enabled;
	const ref = useCallback((element: HTMLElement | null) => {
		if (!active || !element || !isVisiblePostTitleTarget(element)) return;
		element.style.viewTransitionName = 'post-editor-title';
		return () => { element.style.removeProperty('view-transition-name'); };
	}, [active]);
	return { active, ref };
}
