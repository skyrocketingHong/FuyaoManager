import { Temporal } from '../../../lib/time/temporal';

export type RadarCalendarEvent = {
	uid: string;
	summary: string;
	description: string;
	region?: string;
	workouts: string[];
	startDate: string;
	endDate: string;
};

function calendarDate(value: string | undefined) {
	if (!value || !/^\d{8}$/.test(value)) return null;
	try {
		return Temporal.PlainDate.from(`${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`);
	} catch {
		return null;
	}
}

function unescapeText(value: string) {
	return value.replace(/\\([nN\\;,])/g, (_, character: string) =>
		character === 'n' || character === 'N' ? '\n' : character
	);
}

// Only read the exact labelled fields emitted by Radar. Titles and prose never
// establish eligibility. The type filter means "mentioned in the raw rule",
// not that a workout on its own satisfies the challenge.
function calendarMetadata(description: string) {
	if (!description.startsWith('挑战：')) return { workouts: [] };
	const region = /^适用地区：(全球|未知|仅限[^\r\n]+)$/u.exec(description.split('\n', 3)[1] ?? '')?.[1];
	const raw = /\n\nApple 原始规则：\n([^\n]+)\n\n挑战标识：/u.exec(description)?.[1] ?? '';
	const ids = raw.matchAll(/(?:^|[ (])workout\.type\s*==\s*(\d+)(?=$|[ )])/gu);
	return { region, workouts: [...new Set(Array.from(ids, (match) => match[1]))] };
}

export function eventPeriod(event: RadarCalendarEvent, today: string) {
	return event.startDate > today ? 'upcoming' : event.endDate < today ? 'ended' : 'ongoing';
}

export function overlaps(event: RadarCalendarEvent, start: string, end = start) {
	return event.startDate <= end && event.endDate >= start;
}

function readEvent(fields: ReadonlyMap<string, string>): RadarCalendarEvent | null {
	const uid = fields.get('UID');
	const summary = fields.get('SUMMARY');
	const start = calendarDate(fields.get('DTSTART'));
	const rawEnd = fields.get('DTEND');
	const exclusiveEnd = calendarDate(rawEnd);
	if (!uid || !summary || !start) return null;
	if (rawEnd !== undefined && (!exclusiveEnd || Temporal.PlainDate.compare(start, exclusiveEnd) >= 0)) {
		return null;
	}
	const description = unescapeText(fields.get('DESCRIPTION') ?? '');
	return {
		uid: unescapeText(uid),
		summary: unescapeText(summary),
		description,
		...calendarMetadata(description),
		startDate: start.toString(),
		// Radar publishes all-day events; iCalendar DTEND denotes the first day outside the event.
		endDate: (exclusiveEnd?.subtract({ days: 1 }) ?? start).toString()
	};
}

export function parseRadarCalendar(text: string): RadarCalendarEvent[] | null {
	const lines = text.replace(/(?:\r\n|\n|\r)[ \t]/g, '').trim().split(/\r\n|\n|\r/);
	if (lines[0]?.toUpperCase() !== 'BEGIN:VCALENDAR' || lines.at(-1)?.toUpperCase() !== 'END:VCALENDAR') {
		return null;
	}

	const components = ['VCALENDAR'];
	const fields = new Map<string, string>();
	const events: RadarCalendarEvent[] = [];
	const uids = new Set<string>();
	for (const line of lines.slice(1, -1)) {
		if (!line) continue;
		const colon = line.indexOf(':');
		if (colon < 1) return null;
		const property = line.slice(0, colon).split(';', 1)[0].toUpperCase();
		const value = line.slice(colon + 1);
		if (property === 'BEGIN') {
			const component = value.toUpperCase();
			if (component === 'VEVENT' && components.length !== 1) return null;
			components.push(component);
		} else if (property === 'END') {
			const component = value.toUpperCase();
			if (components.length === 1 || components.pop() !== component) return null;
			if (component === 'VEVENT') {
				const event = readEvent(fields);
				if (!event || uids.has(event.uid)) return null;
				events.push(event);
				uids.add(event.uid);
				fields.clear();
			}
		} else if (components.at(-1) === 'VEVENT') {
			fields.set(property, value);
		}
	}
	return components.length === 1 ? events : null;
}
