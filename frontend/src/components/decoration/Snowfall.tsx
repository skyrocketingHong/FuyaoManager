import { useEffect, useRef, useState, type CSSProperties } from 'react';
import './snowfall.css';

const arms = [0, 1, 2, 3, 4, 5] as const;

export default function Snowfall() {
	const field = useRef<HTMLDivElement>(null);
	const [depth, setDepth] = useState(() => Array<number>(12).fill(0));
	const [lanes] = useState(() => Array.from({ length: 12 }, () =>
		Array.from({ length: 2 }, () => ({
			crystal: Math.floor(Math.random() * 3),
			style: Object.fromEntries(Array.from({ length: 4 }, (_, i) =>
				[`--snow-variation-${i + 1}`, Math.random().toFixed(4)])) as CSSProperties
		}))
	));

	useEffect(() => {
		const root = field.current;
		if (!root) return;
		let drag: { flake: HTMLElement; id: number; x: number; y: number } | undefined;
		const release = () => {
			if (!drag) return;
			delete drag.flake.dataset.held;
			drag.flake.style.removeProperty('margin-left');
			drag.flake.style.removeProperty('margin-top');
			drag = undefined;
		};
		// Observe the underlying page. Decorative particles never capture a control's click or scroll.
		const down = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse' || event.button !== 0 || root.closest('[data-paused]') ||
				!(event.target instanceof Element) || event.target.closest('button,a,input,select,textarea,[role="button"],[contenteditable="true"]')) return;
			for (const flake of root.querySelectorAll<HTMLElement>('.snow-particle')) {
				const box = flake.getBoundingClientRect();
				if (!box.width || event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) continue;
				release();
				drag = { flake, id: event.pointerId, x: event.clientX, y: event.clientY };
				flake.dataset.held = 'true';
				break;
			}
		};
		const move = (event: PointerEvent) => {
			if (drag?.id !== event.pointerId || !drag) return;
			drag.flake.style.marginLeft = `${event.clientX - drag.x}px`;
			drag.flake.style.marginTop = `${event.clientY - drag.y}px`;
		};
		const end = (event: PointerEvent) => { if (drag?.id === event.pointerId) release(); };
		document.addEventListener('pointerdown', down, { passive: true });
		document.addEventListener('pointermove', move, { passive: true });
		document.addEventListener('pointerup', end);
		document.addEventListener('pointercancel', end);
		window.addEventListener('blur', release);
		return () => {
			document.removeEventListener('pointerdown', down);
			document.removeEventListener('pointermove', move);
			document.removeEventListener('pointerup', end);
			document.removeEventListener('pointercancel', end);
			window.removeEventListener('blur', release);
			release();
		};
	}, []);

	return <div ref={field}>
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
	</div>;
}
