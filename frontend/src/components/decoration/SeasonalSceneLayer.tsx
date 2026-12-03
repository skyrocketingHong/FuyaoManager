import { useLayoutEffect, useRef } from 'react';
import { createSeasonalScene, type SeasonalEffect } from './seasonalScene';
import './spring-blossoms.css';
import './autumn-leaves.css';
import './summer-pond.css';

export function SeasonalScene({ effect, src }: { effect: SeasonalEffect; src: string }) {
	const host = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		if (!host.current) return;
		const scene = createSeasonalScene(host.current.ownerDocument, effect, src);
		host.current.append(scene);
		return () => scene.remove();
	}, [effect, src]);
	return <div ref={host} />;
}
