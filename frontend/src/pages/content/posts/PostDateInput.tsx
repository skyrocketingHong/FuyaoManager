import { useAnchoredPickerMotion } from '../../../components/useAnchoredPickerMotion';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { DatePicker, Input, TimePicker } from 'antd';
import { t } from '../../../lib/i18n/index';
import {
	dateTimeValue,
	displayTimezone,
	subscribeTime,
	timeSnapshot,
	postDateParts,
	wallTimeToUTC
} from '../../../lib/time/index';
import { fromPickerDate, fromPickerTime, toPickerDate, toPickerTime } from '../../../lib/time/picker';
import { Temporal, type TemporalTypes } from '../../../lib/time/temporal';

export function isValidPostDate(value: string): boolean {
	return postDateParts(value) !== null;
}

export default function PostDateInput({
	id,
	value = '',
	onChange,
	disabled,
	label
}: {
	id?: string;
	value?: string;
	onChange?: (value: string) => void;
	disabled?: boolean;
	label: string;
}) {
	const dateMotion = useAnchoredPickerMotion();
	const timeMotion = useAnchoredPickerMotion();
	const preferences = useSyncExternalStore(subscribeTime, timeSnapshot);
	const [invalidWall, setInvalidWall] = useState(false);
	useEffect(() => {
		setInvalidWall(false);
	}, [value, preferences.timezone]);
	const parts = value ? postDateParts(value) : null;
	const displayed = parts?.time ? dateTimeValue(value, preferences.timezone) : null;
	if (value && (!parts || (parts.time && !displayed))) {
		return (
			<Input
				id={id}
				value={value}
				onChange={(event) => onChange?.(event.target.value)}
				disabled={disabled}
			/>
		);
	}
	const date = displayed?.toPlainDate() ?? (parts ? Temporal.PlainDate.from(parts.date) : null);
	const time = displayed?.toPlainTime() ?? null;
	const offset = displayed?.offset;
	const zoneLabel = offset === '+00:00' ? 'UTC' : offset ? `UTC${offset}` : '';
	function update(wallDate: TemporalTypes.PlainDate, wallTime: TemporalTypes.PlainTime | null, fraction: string) {
		const dateText = wallDate.toString();
		const result = wallTime
			? wallTimeToUTC(dateText, wallTime.toString({ smallestUnit: 'second' }), fraction, preferences.timezone)
			: dateText;
		if (result === null) {
			setInvalidWall(true);
			return;
		}
		setInvalidWall(false);
		onChange?.(result);
	}
	return (
		<div className="post-date-input">
			<DatePicker
				{...dateMotion}
				id={id}
				value={date ? toPickerDate(date) : null}
				disabled={disabled}
				onChange={(next) => {
					if (!next) {
						setInvalidWall(false);
						onChange?.('');
						return;
					}
					update(fromPickerDate(next), time, parts?.fraction ?? '');
				}}
			/>
			<TimePicker
				{...timeMotion}
				aria-label={`${label} ${t('posts.time')}`}
				value={time ? toPickerTime(time) : null}
				format="HH:mm:ss"
				disabled={disabled || !parts}
				onChange={(next) => {
					if (!date) return;
					update(date, next ? fromPickerTime(next) : null, next ? (parts?.fraction ?? '') : '');
				}}
			/>
			{zoneLabel ? (
				<span className="post-date-zone" title={displayTimezone(preferences.timezone)}>
					{zoneLabel}
				</span>
			) : null}
			{invalidWall ? <span role="alert">{t('datetime.invalidLocalTime')}</span> : null}
		</div>
	);
}
