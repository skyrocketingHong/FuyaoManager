import { expect, it } from 'vitest';
import type { FootprintsDoc } from '../../../../../../frontend/src/lib/api/management';
import { exportLocations, parseLocations, previewLocations } from '../../../../../../frontend/src/pages/content/footprints/footprintExchange';

function source(): FootprintsDoc {
	return {
		trips: [{ id: 'private-trip', title: { zh: '杭州', en: 'Hangzhou' }, start: '2025-01-01', end: '2025-01-02',
			published: false, posts: [], places: [], photos: [] }],
		cities: [{
			id: 'hz', type: 'city', name: { zh: '杭州', en: 'Hangzhou' }, adcode: '330100',
			uuid: 'private-city', visitDate: '20240501', coordinates: { lng: 120.15, lat: 30.27 },
			places: [{
				id: 'lake', type: 'spot', name: { zh: '西湖', en: 'West Lake' }, category: '湖泊', uuid: 'private-place',
				coordinates: { lat: 30.23, lng: 120.14 }, visitDate: '20240501', visits: [{ date: '20250501', description: 'Rain' }]
			}]
		}]
	};
}

it('round trips public fields only without accepting imported identities or deleting trips', () => {
	const data = source();
	const text = exportLocations(data.cities);
	expect(text).not.toMatch(/private|uuid|trips/i);
	const rows = parseLocations(text);
	const preview = previewLocations(data, rows, 'GCJ-02');
	expect(preview.changes).toEqual([{ status: 'skipped' }, { status: 'skipped' }]);
	expect(preview.updated).toEqual(data);
	expect(previewLocations({ cities: [] }, rows, 'GCJ-02').updated.cities[0].places?.[0].uuid).toBeUndefined();
});

it('keeps existing identities, children and previous visits on updates', () => {
	const data = source();
	const rows = parseLocations(JSON.stringify({ cities: [{ ...data.cities[0], uuid: 'foreign', _fuyaoUuid: 'foreign',
		visitDate: '2025-06-12', places: undefined }], _fuyaoTrips: [] }));
	const preview = previewLocations(data, rows, 'GCJ-02');
	expect(preview.changes).toEqual([{ status: 'updated' }]);
	expect(preview.updated.cities[0]).toMatchObject({ uuid: 'private-city', visitDate: '20250612', visits: [{ date: '20240501' }] });
	expect(preview.updated.cities[0].places).toEqual(data.cities[0].places);
	expect(preview.updated.trips).toEqual(data.trips);
	expect(data).toEqual(source());
});

it('requires corrections for legacy flat records and converts only explicitly selected WGS-84 coordinates', () => {
	const raw = [{ name: '西湖', category: '景点', coordinates: [120.14, 30.23], visitDate: '2025-03-12' },
		{ name: '杭州', category: '城市', coordinates: [120.15, 30.27], visitDate: '2025-03-12' }];
	const rows = parseLocations(JSON.stringify(raw));
	expect(previewLocations({ cities: [] }, rows, 'GCJ-02').changes.every((c) => c.status === 'conflict')).toBe(true);
	rows[1].id = 'hz';
	rows[1].name.en = 'Hangzhou';
	rows[0].id = 'lake';
	rows[0].name.en = 'West Lake';
	expect(previewLocations({ cities: [] }, rows, 'GCJ-02').changes[0].status).toBe('conflict');
	rows[0].parent = 'hz';
	const preview = previewLocations({ cities: [] }, rows, 'GCJ-02');
	expect(preview.changes.every((c) => c.status === 'added')).toBe(true);
	expect(preview.updated.cities[0].places?.[0].coordinates).toEqual({ lng: 120.14, lat: 30.23 });
	const gps = previewLocations({ cities: [] }, rows, 'WGS-84');
	expect(gps.updated.cities[0].coordinates.lng).not.toBe(120.15);
	expect(rows[1].coordinates.lng).toBe(120.15);
});

it('rejects conflicting IDs, duplicate locations and attempts to reparent existing records', () => {
	const data = source();
	const rows = parseLocations(exportLocations(data.cities));
	const duplicate = { ...rows[0], id: 'other' };
	expect(previewLocations(data, [duplicate], 'GCJ-02').changes[0]).toMatchObject({ issue: 'duplicatePosition' });
	expect(previewLocations(data, [rows[0], rows[0]], 'GCJ-02').changes.map((c) => c.status)).toEqual(['conflict', 'conflict']);
	const city = { ...duplicate, name: { zh: '绍兴', en: 'Shaoxing' } };
	expect(previewLocations(data, [city, rows[1]], 'GCJ-02').changes[1]).toMatchObject({ issue: 'wrongParent' });
});

it.each([
	'cities: []\ncities: []',
	'cities: &a [*a]',
	'cities: !!binary SGVsbG8=',
	'[{ "name":"X","coordinates":[180,90],"visitDate":"2026-01-01" }]',
	'[{ "name":"X","coordinates":[110,28],"visitDate":"2026-02-29" }]',
	'[{ "name":"X","coordinates":[110,28],"visitDate":"2026-03-01","visits":[{"date":"20260301"}] }]'
])('rejects invalid input without saving %s', (text) => {
	expect(() => parseLocations(text)).toThrow();
});
