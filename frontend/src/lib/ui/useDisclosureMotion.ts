import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import type { SelectionInput } from './selectionMotion';
import { useReducedMotion } from './useReducedMotion';

export function useDisclosureMotion(scope: string) {
	const reducedMotion = useReducedMotion();
	const active = useRef<ViewTransition | undefined>(undefined);
	const revision = useRef(0);
	const modality = useRef<SelectionInput | undefined>(undefined);

	useLayoutEffect(() => {
		const skip = () => active.current?.skipTransition();
		window.addEventListener('resize', skip);
		return () => {
			window.removeEventListener('resize', skip);
			revision.current++;
			skip();
			active.current = undefined;
		};
	}, [scope]);

	useLayoutEffect(() => {
		if (reducedMotion) active.current?.skipTransition();
	}, [reducedMotion]);

	function change(update: (flush: boolean) => void | Promise<void>) {
		const requested = ++revision.current;
		const input = modality.current ?? (matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse');
		modality.current = undefined;
		if (active.current || reducedMotion || typeof document.startViewTransition !== 'function' ||
			!globalThis.CSS?.supports('selector(:active-view-transition-type(local-disclosure))') ||
			!globalThis.CSS.supports('view-transition-name', 'match-element') ||
			!globalThis.CSS.supports('view-transition-class', 'disclosure-detail')) {
			active.current?.skipTransition();
			void update(false);
			return;
		}
		const next = document.startViewTransition({
			types: ['local-disclosure', `local-disclosure-${input}`],
			update: () => { if (revision.current === requested) return update(true); }
		});
		active.current = next;
		const finish = () => {
			if (active.current === next) active.current = undefined;
		};
		void next.finished.then(finish, finish);
	}

	return {
		change,
		input: {
			onPointerDownCapture(event: PointerEvent<HTMLElement>) {
				modality.current = event.pointerType === 'mouse' ? 'mouse' : 'touch';
			},
			onKeyDownCapture(event: KeyboardEvent<HTMLElement>) {
				if (event.key === 'Enter' || event.key === ' ') modality.current = 'keyboard';
			}
		}
	};
}
