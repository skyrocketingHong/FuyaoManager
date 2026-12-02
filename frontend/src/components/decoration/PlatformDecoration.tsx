import { useCallback, useState, useSyncExternalStore } from 'react';
import { Button, Tooltip } from 'antd';
import { t } from '../../lib/i18n/index';
import { Temporal } from '../../lib/time/temporal';
import { decorationSnapshot, subscribeDecoration } from '../../lib/ui/decorationPreferences';
import { selectDecorationRule } from '../../lib/ui/decorationSchedule';
import Snowfall from './Snowfall';
import { Christmas, LabourDay, MidAutumn, NationalDay, NewYear, MemorialDay } from './HolidayScenes';
import Icon from '../icons/Icon';

export const decorationEffects = [
	{ id: 'snowfall', label: 'decoration.snowfall', Component: Snowfall },
	{ id: 'new-year', label: 'decoration.fireworks', Component: NewYear },
	{ id: 'labour-day', label: 'decoration.pinwheels', Component: LabourDay },
	{ id: 'mid-autumn', label: 'decoration.moon', Component: MidAutumn },
	{ id: 'national-day', label: 'decoration.lanterns', Component: NationalDay },
	{ id: 'christmas', label: 'decoration.evergreens', Component: Christmas },
	{ id: 'memorial-day', label: 'decoration.monochrome', Component: MemorialDay }
] as const;
const availableEffects = new Set<string>(decorationEffects.map(({ id }) => id));
const reducedMotion = '(prefers-reduced-motion: reduce)';
const forcedColors = '(forced-colors: active)';
const staticEffects = new Set(['memorial-day', 'mid-autumn']);
const noEffect = () => undefined;
const noSubscription = () => () => {};
const isDocumentVisible = () => !document.hidden;
const notVisible = () => false;

function observeVisibility(changed: () => void) {
	document.addEventListener('visibilitychange', changed);
	return () => document.removeEventListener('visibilitychange', changed);
}

function observeSchedule(checkTime: boolean, changed: () => void) {
	const reduced = window.matchMedia(reducedMotion);
	const forced = window.matchMedia(forcedColors);
	let timer: number | undefined;
	const update = () => {
		window.clearTimeout(timer);
		if (checkTime && !document.hidden && !forced.matches) {
			timer = window.setTimeout(update, 60_000 - (Temporal.Now.instant().epochMilliseconds % 60_000));
		}
		changed();
	};
	reduced.addEventListener('change', update);
	forced.addEventListener('change', update);
	window.addEventListener('focus', update);
	document.addEventListener('visibilitychange', update);
	update();
	return () => {
		reduced.removeEventListener('change', update);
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
	const effectId = useSyncExternalStore(enabled ? subscribe : noSubscription, () =>
		enabled && !window.matchMedia(forcedColors).matches
			? selectDecorationRule(rules, window.matchMedia(reducedMotion).matches ? staticEffects : availableEffects)?.effect
			: undefined, noEffect);
	const [pause, setPause] = useState<{ generation: number; effect: string }>();
	const effect = decorationEffects.find(({ id }) => id === effectId);
	const paused = pause?.generation === sessionGeneration && pause.effect === effectId;
	const activeLabel = t(paused ? 'decoration.resume' : 'decoration.pause', { effect: effect ? t(effect.label) : '' });
	return {
		control: effect && (
			<Tooltip title={activeLabel} trigger={['hover', 'focus']}>
				<Button type="text" className="topbar-icon" aria-label={activeLabel}
					icon={<Icon name={paused ? 'play' : 'pause'} size={16} />}
					onClick={() => setPause(paused ? undefined : { generation: sessionGeneration, effect: effect.id })} />
			</Tooltip>
		),
		overlay: effect && (
			<div className="platform-decoration" data-effect={effect.id} data-paused={paused || !visible || undefined} aria-hidden="true" inert>
				<effect.Component key={effect.id} />
			</div>
		)
	};
}
