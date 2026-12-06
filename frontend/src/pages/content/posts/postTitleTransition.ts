import { currentAuthGeneration } from '../../../lib/api/client';
import { pageTransitionSupported } from '../../../lib/navigation/pageTransition';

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
