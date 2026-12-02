import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { startSnowfall } from './snowfallMotion';
import './snowfall.css';

const arms = [0, 1, 2, 3, 4, 5] as const;

export default function Snowfall({ paused }: { paused: boolean }) {
	const field = useRef<HTMLDivElement>(null);
	const bank = useRef<SVGPathElement>(null);
	const motion = useRef<ReturnType<typeof startSnowfall>>(undefined);
	const [depth, setDepth] = useState(() => Array<number>(12).fill(0));
	const [lanes] = useState(() => Array.from({ length: 12 }, () =>
		Array.from({ length: 2 }, () => ({
			crystal: Math.floor(Math.random() * 3),
			style: Object.fromEntries(Array.from({ length: 4 }, (_, i) =>
				[`--snow-variation-${i + 1}`, Math.random().toFixed(4)])) as CSSProperties
		}))
	));

	useEffect(() => {
		if (!field.current || !bank.current) return;
		motion.current = startSnowfall(field.current, bank.current);
		return () => { motion.current?.stop(); motion.current = undefined; };
	}, []);

	useEffect(() => { motion.current?.setPaused(paused); }, [paused]);

	return <div ref={field} className="platform-snowfield">
		{lanes.map((particles, lane) => (
			<span className="snow-lane" key={lane}>
				{particles.map(({ style, crystal }, i) => (
					<span className="snow-particle" data-crystal={crystal} style={style} key={i}
						onAnimationIteration={(event) => {
							if (event.animationName === 'fuyao-snowfall') setDepth((levels) => levels[lane] >= 12 ? levels :
								levels.map((n, j) => lane === j ? n + 1 : n));
						}}>
						{arms.map((arm) => <span className="snow-arm" style={{ '--snow-arm': arm } as CSSProperties} key={arm} />)}
					</span>
				))}
			</span>
		))}
		<div className="snow-bank">{depth.map((n, i) => <i key={i} style={{ height: n * 1.4 }} />)}</div>
		<svg className="snowbank-profile" viewBox="0 0 360 20" preserveAspectRatio="none">
			<path ref={bank} d="M0 20H360Z" />
		</svg>
	</div>;
}
