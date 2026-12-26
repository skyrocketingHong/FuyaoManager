import * as waves from 'distortion-waves';
import {
	createLoginWaveEngine,
	resolveLoginWaveOrigin,
	type LoginWavePointer
} from 'manager-ui/motion/loginWave';

const engine = createLoginWaveEngine(waves);
const motionPreference = '(prefers-reduced-motion: reduce), (forced-colors: active)';
let stopPrevious: (() => void) | undefined;

/** Stage only the outgoing auth surface. Never wait before invoking WebAuthn
 * or pass the authenticated workspace to the snapshot renderer. */
export function prepareLoginWave(button: HTMLElement | null, pointer?: LoginWavePointer) {
	const root = button?.closest<HTMLElement>('.auth-layout');
	if (!root || !button || typeof WebGL2RenderingContext === 'undefined') return;
	const width = window.innerWidth;
	const height = window.innerHeight;
	const blocked = () =>
		document.hidden ||
		root.hasAttribute('data-motion-paused') ||
		width !== window.innerWidth ||
		height !== window.innerHeight ||
		matchMedia(motionPreference).matches;
	if (blocked()) return;

	const origin = resolveLoginWaveOrigin(button.getBoundingClientRect(), pointer, performance.now(), width, height);
	// Leave the synchronous user-activation handler free for the authenticator.
	const snapshot = Promise.resolve().then(() => engine.captureViewportSnapshot(root)).catch(() => null);
	return () => {
		if (blocked()) return;
		stopPrevious?.();
		const host = document.createElement('div');
		host.setAttribute('aria-hidden', 'true');
		host.className = 'auth-login-wave';
		let dispose: (() => void) | undefined;
		function finish() {
			if (stopPrevious !== finish) return;
			stopPrevious = undefined;
			host.remove();
			dispose?.();
		}
		stopPrevious = finish;
		void snapshot.then((contentCanvas) => {
			if (stopPrevious !== finish || blocked()) return finish();
			document.body.append(host);
			dispose = engine.play(host, {
				...origin, viewportWidth: width, viewportHeight: height, contentCanvas, reducedMotion: false
			}, finish);
		}).catch(finish);
	};
}
