import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { Button } from 'antd';
import { t } from '../../lib/i18n/index';
import { useReducedMotion } from '../../lib/ui/useReducedMotion';
import './dynamic-island-preview.css';

// AppBench Motion's Dynamic Island demo uses these three sample states.
const states = [
	{ name: 'compact', label: 'AppBench AI' },
	{ name: 'listening', label: 'Listening...' },
	{ name: 'paid', label: '✓ Paid ¥38' }
] as const;

const nextState = (index: number) => (index + 1) % states.length;
const isVisible = () => !document.hidden;
const isServerVisible = () => false;

function subscribeVisibility(notify: () => void) {
	document.addEventListener('visibilitychange', notify);
	return () => document.removeEventListener('visibilitychange', notify);
}

export default function DynamicIslandPreview({ active }: { active: boolean }) {
	const titleId = useId();
	const reducedMotion = useReducedMotion();
	const visible = useSyncExternalStore(subscribeVisibility, isVisible, isServerVisible);
	const [index, setIndex] = useState(0);
	const [paused, setPaused] = useState(false);
	const playing = active && visible && !reducedMotion && !paused;
	const { name, label } = states[index];

	useEffect(() => {
		if (!playing) return;
		const interval = window.setInterval(() => setIndex(nextState), 1900);
		return () => window.clearInterval(interval);
	}, [playing]);

	return (
		<div className="dynamic-island-preview" role="group" aria-labelledby={titleId}>
			<div className="dynamic-island-preview-header">
				<span id={titleId}>{t('capsule.preview')}</span>
				{!reducedMotion && (
					<Button type="text" size="small" onClick={() => setPaused((value) => !value)}>
						{t(paused ? 'capsule.resume' : 'capsule.pause')}
					</Button>
				)}
			</div>
			<div className="dynamic-island-preview-stage" data-playing={playing}>
				<button
					type="button"
					className="dynamic-island"
					data-state={name}
					aria-label={t('capsule.advance', { state: label })}
					onClick={() => setIndex(nextState)}
				>
					<span className="dynamic-island-dot" aria-hidden="true" />
					<span className="dynamic-island-label" lang="en">{label}</span>
					<span className="dynamic-island-wave" aria-hidden="true">
						<i /><i /><i /><i />
					</span>
				</button>
			</div>
		</div>
	);
}
