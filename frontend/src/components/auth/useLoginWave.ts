import { useEffect, useRef, type MouseEvent } from 'react';
import type { LoginWavePointer } from 'manager-ui/motion/loginWave';

let engine: typeof import('./loginWave') | undefined;

// Loading or rendering the optional animation must never defer a WebAuthn user gesture.
export function useLoginWave() {
	const ref = useRef<HTMLButtonElement>(null);
	const pointer = useRef<LoginWavePointer>(undefined);
	useEffect(() => {
		if (
			typeof WebGL2RenderingContext !== 'undefined' &&
			!matchMedia('(prefers-reduced-motion: reduce)').matches
		)
			void import('./loginWave')
				.then((module) => {
					engine = module;
				})
				.catch(() => {});
	}, []);
	return {
		button: {
			ref,
			onClickCapture(event: MouseEvent<HTMLButtonElement>) {
				pointer.current = event.detail
					? { x: event.clientX, y: event.clientY, time: performance.now() }
					: undefined;
			}
		},
		prepare() {
			const point = pointer.current;
			pointer.current = undefined;
			try {
				const play = engine?.prepareLoginWave(ref.current, point);
				return () => {
					try { play?.(); } catch { /* Authentication is already complete. */ }
				};
			} catch { return undefined; }
		}
	};
}
