/**
 * LoginAurora: the continuous aurora behind the sign-in and passkey pages
 * (robot-platform's modules/login/ui/src/LoginAurora.tsx, commit b336dd75).
 * A canvas covering the screen, drawn at a lower resolution and softened by
 * a CSS blur, shows two ribbons of light drifting through a 7.2-second loop.
 *
 * While `moving` is false the canvas shows the current frame and no frames
 * are requested. Playback also stops when the tab is hidden and continues
 * from the same point of the loop when it is shown again or motion resumes.
 * Without a 2D context nothing is drawn and the sky gradient alone shows.
 */
import { useEffect, useRef } from 'react';
import { mountAurora } from './aurora-playback';

export function LoginAurora({ moving, className = "login-aurora" }: { moving: boolean; className?: string }) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const playback = useRef<ReturnType<typeof mountAurora>>(undefined);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const aurora = mountAurora(canvas);
		playback.current = aurora;
		return () => aurora?.dispose();
	}, []);

	useEffect(() => {
		playback.current?.setMoving(moving);
	}, [moving]);

	return (
		<div className={className} aria-hidden="true">
			<canvas ref={canvasRef} />
		</div>
	);
}
