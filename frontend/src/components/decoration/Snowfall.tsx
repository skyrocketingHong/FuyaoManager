import { useState, type CSSProperties } from 'react';
import './snowfall.css';

const arms = [0, 1, 2, 3, 4, 5] as const;

// Six mirrored branches per particle, from robot-platform's PlatformBackground
// and modules/decoration.snow (303a00e6). Generate the shape once per particle.
export default function Snowfall() {
	const [lanes] = useState(() => Array.from({ length: 12 }, () =>
		Array.from({ length: 2 }, () => Object.fromEntries(
			Array.from({ length: 4 }, (_, index) => [`--snow-variation-${index + 1}`, Math.random().toFixed(4)])
		) as CSSProperties)
	));
	return lanes.map((particles, lane) => (
		<span className="snow-lane" key={lane}>
			{particles.map((style, particle) => (
				<span className="snow-particle" style={style} key={particle}>
					{arms.map((arm) => <span className="snow-arm" style={{ '--snow-arm': arm } as CSSProperties} key={arm} />)}
				</span>
			))}
		</span>
	));
}
