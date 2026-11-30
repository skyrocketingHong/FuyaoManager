import type { TemporalTypes } from './temporal';

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const patternTokens = /\[([^\]]+)]|YYYY|YY|M{1,4}|Do|D{1,2}|d{1,4}|H{1,2}|h{1,2}|a|A|m{1,2}|s{1,2}|Z{1,2}|SSS|Q|Wo|wo|ww|w|gggg|zzz|z|X|x|k{1,2}/g;

function pad(value: number, width = 2): string {
	return String(value).padStart(width, '0');
}

function ordinal(value: number): string {
	const suffixes = ['th', 'st', 'nd', 'rd'];
	return `${value}${Math.floor(value % 100 / 10) === 1 ? 'th' : suffixes[value % 10] ?? 'th'}`;
}

// Preserve the persisted pattern syntax, including the English locale defaults
// and the extra tokens that Ant Design's original picker enabled.
export function formatZonedTime(value: TemporalTypes.ZonedDateTime, pattern: string): string {
	const wall = value.toPlainDateTime();
	const { year, month, day, hour, minute, second, millisecond } = wall;
	const weekday = wall.dayOfWeek % 7;
	const hour12 = hour % 12 || 12;
	const meridiem = hour < 12 ? 'AM' : 'PM';
	const offset = value.offset.slice(0, 6);
	return pattern.replace(patternTokens, (token, literal?: string) => {
		if (literal !== undefined) return literal;
		switch (token) {
			case 'YY': return String(year).slice(-2);
			case 'YYYY': return pad(year, 4);
			case 'M': return String(month);
			case 'MM': return pad(month);
			case 'MMM': return months[month - 1].slice(0, 3);
			case 'MMMM': return months[month - 1];
			case 'D': return String(day);
			case 'DD': return pad(day);
			case 'Do': return ordinal(day);
			case 'd': return String(weekday);
			case 'dd': return weekdays[weekday].slice(0, 2);
			case 'ddd': return weekdays[weekday].slice(0, 3);
			case 'dddd': return weekdays[weekday];
			case 'H': return String(hour);
			case 'HH': return pad(hour);
			case 'h': return String(hour12);
			case 'hh': return pad(hour12);
			case 'k': return String(hour || 24);
			case 'kk': return pad(hour || 24);
			case 'm': return String(minute);
			case 'mm': return pad(minute);
			case 's': return String(second);
			case 'ss': return pad(second);
			case 'SSS': return pad(millisecond, 3);
			case 'a': return meridiem.toLowerCase();
			case 'A': return meridiem;
			case 'Z': return offset;
			case 'ZZ': return offset.replace(':', '');
			case 'Q': return String(Math.ceil(month / 3));
			case 'X': return String(Math.floor(value.epochMilliseconds / 1000));
			case 'x': return String(value.epochMilliseconds);
			case 'Wo':
			case 'wo':
			case 'w':
			case 'ww':
			case 'gggg': {
				// The English week starts Sunday, with January 1 in week one.
				const weekEnd = wall.toPlainDate().add({ days: 6 - weekday });
				const week = Math.ceil(weekEnd.dayOfYear / 7);
				if (token === 'gggg') return String(weekEnd.year);
				if (token === 'w') return String(week);
				if (token === 'ww') return pad(week);
				return ordinal(week);
			}
			case 'z':
			case 'zzz': {
				if (/^[+-]/.test(value.timeZoneId)) return `GMT${offset}`;
				const formatter = new Intl.DateTimeFormat('en-US', {
					timeZone: value.timeZoneId,
					timeZoneName: token === 'zzz' ? 'long' : 'short'
				});
				return formatter.formatToParts(value.epochMilliseconds).find(({ type }) => type === 'timeZoneName')?.value ?? offset;
			}
			default: return token;
		}
	});
}
