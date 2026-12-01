// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import page from '../../../../../deploy/fuyao-admin/static-page/index.html?raw';

const loadPage = () => import('../../../../../deploy/fuyao-admin/static-page/public-page.js');

beforeEach(() => {
	vi.resetModules();
	const html = new DOMParser().parseFromString(page, 'text/html');
	document.documentElement.replaceChildren(html.head, html.body);
});

afterEach(() => {
	vi.unstubAllGlobals();
	for (const key of Object.keys(document.documentElement.dataset)) {
		delete document.documentElement.dataset[key];
	}
});

it('renders published text without parsing markup and selects the platform template', async () => {
	const title = '<img src=x>';
	const notice = '<a href="/api/v1/session">查看</a>\n请联系管理员。';
	const request = vi.fn(async () => Response.json({
		title, notice, noticePreset: 'custom', template: 'compact', colorScheme: 'dark', background: 'plain',
	}));
	vi.stubGlobal('fetch', request);
	await loadPage();

	expect(request).toHaveBeenCalledWith('/page-settings.json', expect.objectContaining({ credentials: 'omit', redirect: 'error' }));
	expect(document.title).toBe(`${title} · 访问说明`);
	expect(document.getElementById('page-title')?.textContent).toBe(title);
	expect(document.getElementById('notice-primary')?.textContent).toBe(notice);
	expect(document.querySelector('#page-title img, #notice-primary a')).toBeNull();
	expect(document.getElementById('notice-secondary')?.hidden).toBe(true);
	expect(document.documentElement.dataset).toMatchObject({ template: 'compact', colorScheme: 'dark', background: 'plain' });
	expect((document.getElementById('legacy-appearance') as HTMLLinkElement).disabled).toBe(true);
});

it('uses the bundled bilingual notice and appearance when settings are absent', async () => {
	vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
	await loadPage();

	expect(document.getElementById('page-title')?.textContent).toBe('FuyaoManager');
	expect(document.getElementById('notice-secondary')?.hidden).toBe(false);
	expect(document.documentElement.dataset.template).toBeUndefined();
	expect((document.getElementById('legacy-appearance') as HTMLLinkElement).disabled).toBeFalsy();
});
