import { parseDocument, stringify } from 'yaml';
import type { FootprintCity, FootprintPlace, FootprintsDoc } from '../../../lib/api/management';
import { wgs84ToGcj02 } from '../../../lib/geo/coordinates';
import { validCalendarDate } from '../../../lib/time';

export type Datum = 'GCJ-02' | 'WGS-84';
type Point = FootprintCity | FootprintPlace;
export type ImportRow = Omit<FootprintCity, 'uuid' | 'places' | 'type'> & {
	type?: Point['type'];
	parent?: string;
	parentRow?: number;
};
type Conflict = 'idInvalid' | 'duplicateId' | 'duplicatePosition' | 'wrongParent' | 'ioFix' | 'badFile';
type Change = { status: 'added' | 'updated' | 'skipped' } | { status: 'conflict'; issue: Conflict };

export const maxFileBytes = 1 << 20;

function record(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid location');
	return value as Record<string, unknown>;
}

function text(value: unknown): string {
	if (value == null) return '';
	if (typeof value !== 'string') throw new Error('Expected text');
	return value;
}

function visitDate(value: unknown) {
	const date = String(value).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
	if (!validCalendarDate(date)) throw new Error('Invalid visit date');
	return date.replaceAll('-', '');
}

function coordinates(value: unknown) {
	const [lng, lat] = Array.isArray(value) ? value : [record(value).lng, record(value).lat];
	if (typeof lng !== 'number' || typeof lat !== 'number' ||
		!(lng >= 73 && lng <= 136 && lat >= 18 && lat <= 54)) throw new Error('Invalid coordinates');
	return { lng, lat };
}

// Explicit projection in both directions keeps private fields (including
// nested identities and trip references) out of portable files and drafts.
function fields(row: Record<string, unknown>) {
	const name = typeof row.name === 'string' ? { zh: row.name, en: row.nameEn } : record(row.name);
	const date = visitDate(row.visitDate);
	const seen = new Set([date]);
	if (row.visits != null && !Array.isArray(row.visits)) throw new Error('Invalid visits');
	const visits = row.visits?.map((item: unknown) => {
		const visit = record(item);
		const date = visitDate(visit.date);
		const description = text(visit.description);
		if (seen.has(date) || new TextEncoder().encode(description).length > 8000) throw new Error('Invalid visit');
		seen.add(date);
		return { date, ...(description && { description }) };
	});
	return {
		id: text(row.id).trim(), name: { zh: text(name.zh).trim(), en: text(name.en).trim() },
		visitDate: date, coordinates: coordinates(row.coordinates),
		...(row.description != null && { description: text(row.description) }),
		...(row.category != null && { category: text(row.category) }),
		...(visits && { visits })
	};
}

export function parseLocations(input: string): ImportRow[] {
	const doc = parseDocument(input, { strict: true, uniqueKeys: true });
	if (doc.errors.length || doc.warnings.length) throw new Error('Invalid document');
	const value: unknown = doc.toJS({ maxAliasCount: 0 });
	if (Array.isArray(value)) {
		return value.map((item) => {
			const raw = record(item);
			const type = raw.type ?? raw.category;
			return { ...fields(raw), parent: text(raw.cityId),
				type: type === '城市' || type === 'city' ? 'city' :
					type === '景点' || type === '地点' || type === 'spot' || type === 'place' ? 'spot' : undefined
			};
		});
	}
	const cities = record(value).cities;
	if (!Array.isArray(cities)) throw new Error('Expected cities');
	const rows: ImportRow[] = [];
	for (const item of cities) {
		const city = record(item);
		if (city.type && city.type !== 'city') throw new Error('Invalid city');
		const parentRow = rows.length;
		rows.push({ ...fields(city), type: 'city', ...(city.adcode != null && { adcode: text(city.adcode) }) });
		if (city.places == null) continue;
		if (!Array.isArray(city.places)) throw new Error('Invalid places');
		for (const child of city.places) {
			const place = record(child);
			if (place.type && place.type !== 'spot' && place.type !== 'place') throw new Error('Invalid place');
			rows.push({ ...fields(place), type: 'spot', parentRow });
		}
	}
	return rows;
}

function unchanged(before: Point, after: Point) {
	// JSON wire order can differ from the YAML projection (e.g. lat before lng).
	if (before.type === 'city' && after.type === 'city' && before.adcode !== after.adcode) return false;
	return JSON.stringify(fields(before)) === JSON.stringify(fields(after));
}

function keyOf(item: Point) {
	return JSON.stringify([item.name.zh, item.coordinates.lng, item.coordinates.lat, item.type]);
}

export function previewLocations(current: FootprintsDoc, rows: ImportRow[], datum: Datum) {
	const changes: Change[] = [];
	const cities = current.cities.map((city) => ({ ...city, places: [...(city.places ?? [])] }));
	const existing = new Map<string, { item: Point; parent?: string }>();
	const sameLocation = new Map<string, string>();
	const owners = new Map(cities.map((city) => [city.id, city]));
	for (const city of cities) {
		existing.set(city.id, { item: city });
		sameLocation.set(keyOf(city), city.id);
		for (const spot of city.places) {
			existing.set(spot.id, { item: spot, parent: city.id });
			sameLocation.set(keyOf(spot), spot.id);
		}
	}
	const counts = new Map<string, number>();
	for (const row of rows) counts.set(row.id, (counts.get(row.id) ?? 0) + 1);

	function merge(row: ImportRow): Change {
		const { id, type, name, parentRow, parent: specified, adcode, ...rest } = row;
		if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return { status: 'conflict', issue: 'idInvalid' };
		if (counts.get(id)! > 1) return { status: 'conflict', issue: 'duplicateId' };
		const parent = type === 'spot' ? (parentRow == null ? specified : rows[parentRow].id) : undefined;
		if (!type || !name.zh.trim() || !name.en.trim() || (type === 'spot' && !owners.has(parent ?? ''))) {
			return { status: 'conflict', issue: 'ioFix' };
		}
		const old = existing.get(id);
		if (old && (old.item.type !== type || old.parent !== parent)) return { status: 'conflict', issue: 'wrongParent' };
		const { lng, lat } = row.coordinates;
		const mapped = datum === 'WGS-84' ? wgs84ToGcj02({ latitude: lat, longitude: lng }) : null;
		const next = { ...old?.item, ...rest, id, name, type,
			coordinates: mapped ? { lng: mapped.longitude, lat: mapped.latitude } : row.coordinates };
		try { coordinates(next.coordinates); } catch { return { status: 'conflict', issue: 'badFile' }; }
		const key = keyOf(next);
		if (sameLocation.has(key) && sameLocation.get(key) !== id) return { status: 'conflict', issue: 'duplicatePosition' };
		sameLocation.set(key, id);
		if (old) {
			// Omitted visits never delete earlier visits; a new primary date moves
			// the old one into history. Explicit edits use the normal entry form.
			const history = new Map((old.item.visits ?? []).map((visit) => [visit.date, visit]));
			if (next.visitDate !== old.item.visitDate) {
				history.set(old.item.visitDate, { date: old.item.visitDate, description: old.item.description });
			}
			for (const visit of row.visits ?? []) history.set(visit.date, visit);
			history.delete(next.visitDate);
			if (history.size) next.visits = [...history.values()];
		}
		if (parent) {
			const list = owners.get(parent)!.places;
			const place: FootprintPlace = { ...next, type: 'spot' };
			if (old) list[list.indexOf(old.item as FootprintPlace)] = place;
			else list.push(place);
		} else {
			const city = { ...next, type: 'city' as const, ...(adcode && { adcode }), places: owners.get(id)?.places ?? [] };
			if (old) cities[cities.indexOf(old.item as typeof city)] = city;
			else cities.push(city);
			owners.set(id, city);
			if (old) return { status: unchanged(old.item, city) ? 'skipped' : 'updated' };
		}
		return { status: !old ? 'added' : unchanged(old.item, next) ? 'skipped' : 'updated' };
	}
	// Legacy files need not put the city before its places.
	for (const city of [true, false]) rows.forEach((row, i) => {
		if ((row.type === 'city') === city) changes[i] = merge(row);
	});
	const updated = { ...current, cities };
	const tooLarge = new TextEncoder().encode(JSON.stringify({ footprints: updated })).length > maxFileBytes;
	return { updated, changes, tooLarge };
}

export function exportLocations(cities: FootprintCity[]) {
	const result = cities.map((city) => ({
		...fields(city), type: 'city', ...(city.adcode && { adcode: city.adcode }),
		places: city.places?.map((spot) => ({ ...fields(spot), type: 'spot' }))
	}));
	return stringify({ cities: result }, { aliasDuplicateObjects: false });
}
