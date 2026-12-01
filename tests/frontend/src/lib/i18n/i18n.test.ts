import { describe, expect, it } from 'vitest';
import baseEn from '../../../../../frontend/src/lib/i18n/locales/en-US.json';
import baseZh from '../../../../../frontend/src/lib/i18n/locales/zh-CN.json';

import contentEn from '../../../../../frontend/src/lib/i18n/locales/content-workflow.en-US.json';
import contentZh from '../../../../../frontend/src/lib/i18n/locales/content-workflow.zh-CN.json';

const en = { ...baseEn, ...contentEn };
const zh = { ...baseZh, ...contentZh };

describe('i18n dictionaries', () => {
	it('cover the identical key set in both locales', () => {
		expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
	});

	it('have no empty values', () => {
		for (const [key, value] of Object.entries(en)) {
			expect(value, `en-US.${key}`).not.toBe('');
		}
		for (const [key, value] of Object.entries(zh)) {
			expect(value, `zh-CN.${key}`).not.toBe('');
		}
	});

	it('keeps placeholder markers consistent between locales', () => {
		const placeholders = (value: string) => (value.match(/\{[^}]+\}/g) ?? []).sort();
		for (const [key, value] of Object.entries(en)) {
			expect(placeholders(zh[key as keyof typeof zh] ?? ''), key).toEqual(placeholders(value));
		}
	});
});
