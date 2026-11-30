import dayjs, { type Dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Temporal, type TemporalTypes } from './temporal';

dayjs.extend(utc);

// Ant Design's pickers use Day.js values. The UTC wrappers carry civil fields
// through the UI without applying the browser's timezone or DST transitions.
export function toPickerDate(date: TemporalTypes.PlainDate): Dayjs {
	return dayjs.utc(`${date.toString()}T12:00:00Z`);
}

export function fromPickerDate(date: Dayjs): TemporalTypes.PlainDate {
	return Temporal.PlainDate.from({ year: date.year(), month: date.month() + 1, day: date.date() });
}

export function toPickerTime(time: TemporalTypes.PlainTime): Dayjs {
	return dayjs.utc(`2000-01-01T${time.toString({ smallestUnit: 'second' })}Z`);
}

export function fromPickerTime(time: Dayjs): TemporalTypes.PlainTime {
	return Temporal.PlainTime.from({ hour: time.hour(), minute: time.minute(), second: time.second() });
}

// Audit timestamps have a real offset and the picker displays browser local time.
export function toPickerInstant(instant: TemporalTypes.Instant): Dayjs {
	return dayjs(instant.epochMilliseconds);
}

export function fromPickerInstant(value: Dayjs, original?: TemporalTypes.Instant): TemporalTypes.Instant {
	const milliseconds = value.valueOf();
	// An unchanged endpoint can retain precision beyond the picker's milliseconds.
	return original?.epochMilliseconds === milliseconds
		? original
		: Temporal.Instant.fromEpochMilliseconds(milliseconds);
}
