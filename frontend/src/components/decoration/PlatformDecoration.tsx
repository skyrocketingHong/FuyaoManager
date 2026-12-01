import { useCallback, useState, useSyncExternalStore } from 'react';
import { Button, Tooltip } from 'antd';
import { t } from '../../lib/i18n/index';
import { Temporal } from '../../lib/time/temporal';
import { decorationSnapshot, subscribeDecoration } from '../../lib/ui/decorationPreferences';
import { selectDecorationRule } from '../../lib/ui/decorationSchedule';
import Snowfall from './Snowfall';
import Icon from '../icons/Icon';

export const decorationEffects = [{ id: 'snowfall', label: 'decoration.snowfall', Component: Snowfall }] as const;
const availableEffects = new Set<string>(decorationEffects.map(({ id }) => id));
const motionRestrictions = '(prefers-reduced-motion: reduce), (forced-colors: active)';
const noEffect = () => undefined;
const noSubscription = () => () => {};
const isDocumentVisible = () => !document.hidden;
const notVisible = () => false;

function observeVisibility(changed: () => void) {
	document.addEventListener('visibilitychange', changed);
	return () => document.removeEventListener('visibilitychange', changed);
}

function observeSchedule(checkTime: boolean, changed: () => void) {
	const restrictions = window.matchMedia(motionRestrictions);
	let timer: number | undefined;
	const update = () => {
		window.clearTimeout(timer);
		if (checkTime && !document.hidden && !restrictions.matches) {
			timer = window.setTimeout(update, 60_000 - (Temporal.Now.instant().epochMilliseconds % 60_000));
		}
		changed();
	};
	restrictions.addEventListener('change', update);
	window.addEventListener('focus', update);
	document.addEventListener('visibilitychange', update);
	update();
	return () => {
		restrictions.removeEventListener('change', update);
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
		enabled && !window.matchMedia(motionRestrictions).matches
			? selectDecorationRule(rules, availableEffects)?.effect
			: undefined, noEffect);
	const [pause, setPause] = useState<{ generation: number; effect: string }>();
	const effect = decorationEffects.find(({ id }) => id === effectId);
	const paused = pause?.generation === sessionGeneration && pause.effect === effectId;
	const activeLabel = t(paused ? 'decoration.resume' : 'decoration.pause');
	return {
		control: effect && (
			<Tooltip title={activeLabel} trigger={['hover', 'focus']}>
				<Button type="text" className="topbar-icon" aria-label={activeLabel}
					icon={<Icon name={paused ? 'play' : 'pause'} size={16} />}
					onClick={() => setPause(paused ? undefined : { generation: sessionGeneration, effect: effect.id })} />
			</Tooltip>
		),
		overlay: effect && (
			<div className="platform-decoration" data-paused={paused || !visible || undefined} aria-hidden="true" inert>
				<effect.Component key={effect.id} />
			</div>
		)
	};
}
