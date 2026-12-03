import { useEffect, useRef } from 'react';
import { startFireworks } from './fireworksMotion';

export function Fireworks({ paused }: { paused: boolean }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const motion = useRef<ReturnType<typeof startFireworks>>(undefined);

	useEffect(() => {
		if (!canvas.current) return;
		motion.current = startFireworks(canvas.current);
		return () => { motion.current?.stop(); motion.current = undefined; };
	}, []);
	useEffect(() => { motion.current?.pause(paused); }, [paused]);

	return <canvas className="decoration-fireworks" ref={canvas} />;
}
