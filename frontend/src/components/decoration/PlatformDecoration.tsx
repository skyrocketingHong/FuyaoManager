import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { Button, Tooltip } from 'antd';
import { t } from '../../lib/i18n/index';
import { Temporal } from '../../lib/time/temporal';
import { decorationSnapshot, subscribeDecoration } from '../../lib/ui/decorationPreferences';
import { decorationEffects } from '../../lib/ui/decorationCatalog';
import { useReducedMotion } from '../../lib/ui/useReducedMotion';
import { selectDecorationRules } from '../../lib/ui/decorationSchedule';
import Snowfall from './Snowfall';
import { HolidayScene } from './HolidayScenes';
import { Fireworks } from './Fireworks';
import Icon from '../icons/Icon';

const availableEffects = new Set<string>(decorationEffects.map(({ id }) => id));
const forcedColors = '(forced-colors: active)';
const staticEffects = new Set([...availableEffects].filter(id => id !== 'snowfall' && id !== 'santa-flight' && id !== 'spring-blossoms' && id !== 'autumn-leaves'));
const unavailable = () => '';
const noSubscription = () => () => {};
const isDocumentVisible = () => !document.hidden;
const notVisible = () => false;

function observeVisibility(changed: () => void) {
	document.addEventListener('visibilitychange', changed);
	return () => document.removeEventListener('visibilitychange', changed);
}

function observeSchedule(checkTime: boolean, changed: () => void) {
	const forced = window.matchMedia(forcedColors);
	let timer: number | undefined;
	const update = () => {
		window.clearTimeout(timer);
		if (checkTime && !document.hidden && !forced.matches) {
			timer = window.setTimeout(update, 60_000 - (Temporal.Now.instant().epochMilliseconds % 60_000));
		}
		changed();
	};
	forced.addEventListener('change', update);
	window.addEventListener('focus', update);
	document.addEventListener('visibilitychange', update);
	update();
	return () => {
		forced.removeEventListener('change', update);
		window.removeEventListener('focus', update);
		document.removeEventListener('visibilitychange', update);
		window.clearTimeout(timer);
	};
}

// Adapted from robot-platform/frontend/components/platform/PlatformDecoration.tsx.
export function usePlatformDecoration(eligible: boolean, sessionGeneration: number) {
	const rules = useSyncExternalStore(subscribeDecoration, decorationSnapshot);
	const enabled = eligible && rules.some((rule) => rule.enabled && availableEffects.has(rule.effect));
	const visible = useSyncExternalStore(enabled ? observeVisibility : noSubscription, isDocumentVisible, notVisible);
	const checkTime = rules.some((rule) => rule.enabled && availableEffects.has(rule.effect) &&
		(rule.schedule.mode !== 'always' || Boolean(rule.dateRange)));
	const subscribe = useCallback((changed: () => void) => observeSchedule(checkTime, changed), [checkTime]);
	const reduced = useReducedMotion();
	// A local minute also reflects a time-zone change when the window regains focus.
	const minute = useSyncExternalStore(enabled ? subscribe : noSubscription, () => {
		if (!enabled || window.matchMedia(forcedColors).matches) return '';
		return checkTime ? Temporal.Now.plainDateTimeISO().toString({ smallestUnit: 'minute' }) : 'always';
	}, unavailable);
	const active = useMemo(() => {
		if (!minute) return [];
		const now = minute === 'always' ? undefined : Temporal.PlainDateTime.from(minute);
		return selectDecorationRules(rules, reduced ? staticEffects : availableEffects, now).map(rule => rule.effect);
	}, [minute, reduced, rules]);
	const [pausedSession, setPausedSession] = useState<number>();
	const paused = pausedSession === sessionGeneration;
	const hidden = paused || !visible;
	const single = active.length === 1 && decorationEffects.find(({ id }) => id === active[0]);
	const label = single
		? t(paused ? 'decoration.resume' : 'decoration.pause', { effect: t(single.label) })
		: t(paused ? 'decoration.resumeAll' : 'decoration.pauseAll');
	return {
		control: active.length > 0 && (
			<Tooltip title={label} trigger={['hover', 'focus']}>
				<Button type="text" className="topbar-icon" aria-label={label}
					icon={<Icon name={paused ? 'play' : 'pause'} size={16} />}
					onClick={() => setPausedSession(paused ? undefined : sessionGeneration)} />
			</Tooltip>
		),
		overlay: active.map(id => (
			<div key={id} className="platform-decoration" data-effect={id} data-paused={hidden || undefined} aria-hidden="true" inert>
				{id === 'snowfall' ? <Snowfall paused={hidden} /> : id !== 'memorial-day' && <>{id === 'fireworks' && !reduced && <Fireworks paused={hidden} />}<HolidayScene effect={id} /></>}
			</div>
		))
	};
}
