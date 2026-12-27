import assert from 'node:assert/strict';
import test from 'node:test';
import { buildNumberFor, promote } from '../build-number.mjs';
import { checkManagerUI, checkUITransition } from '../manager-ui-release.mjs';

const ui = {
	name: 'manager-ui',
	version: '27.2.6',
	buildTrain: '1C',
	build: 1,
	buildNumber: '1C1'
};

test('stable package metadata and migration are independent of host Beta counters', () => {
	assert.equal(checkManagerUI(ui).archive, 'manager-ui-27.2.6.tgz');
	const old = { name: 'manager-ui', version: '27.2.5' };
	checkUITransition(old, ui);
	assert.throws(() => checkUITransition(old, { ...ui, build: 2, buildNumber: '1C2' }));
	assert.throws(() => checkManagerUI({ ...ui, betaFrom: 1 }));
	assert.throws(() => checkManagerUI({ ...ui, buildNumber: '1C2' }));
	assert.throws(() => checkManagerUI({ ...ui, buildTrain: '1B', buildNumber: '1B1' }));
	assert.throws(() => checkManagerUI({ ...ui, version: '27.2.6-rc.1' }));
});

test('patch promotion and previous-release checks reject reused build numbers', () => {
	const next = { ...ui };
	next.buildNumber = promote(next, '27.2.7');
	assert.equal(next.buildNumber, '1C2');
	checkUITransition(ui, next);
	assert.throws(() => checkUITransition(ui, { ...ui, version: next.version }));
	assert.throws(() => checkUITransition(next, ui));
	assert.throws(() => promote(next, '27.3.1'));
});

test('target minor determines letters, serial 9 is independent of channel', () => {
	const base = { version: '27.2.2', buildTrain: '1C', build: 9 };
	assert.equal(buildNumberFor(base), '1C9');
	assert.equal(buildNumberFor({ ...base, betaFrom: 8 }), '1C99');
	assert.equal(promote({ ...base, betaFrom: 8 }, '27.4.0'), '1E2');
	assert.equal(promote({ ...base }, '27.26.0'), '1AA1');
	assert.equal(promote({ ...base }, '28.0.0'), '2A1');
	assert.throws(() => promote({ ...base }, '28.1.0'));
});
