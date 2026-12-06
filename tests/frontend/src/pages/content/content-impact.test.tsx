// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import SiteBoundary from '../../../../../frontend/src/components/layout/SiteBoundary';
import SiteDeploymentPage from '../../../../../frontend/src/pages/sites/[siteId]/releases/SiteDeploymentPage';
import ContentImpactAction from '../../../../../frontend/src/pages/content/ContentImpactAction';
import * as workflow from '../../../../../frontend/src/lib/api/content-workflow';
import { platformContent } from '../../../../../frontend/src/lib/api/content';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';

vi.mock('../../../../../frontend/src/lib/api/content-workflow', async (original) => ({
	...(await original<object>()),
	getContentImpact: vi.fn()
}));

const postId = '11111111-1111-1111-1111-111111111111';
const digest = 'sha256:' + 'a'.repeat(64);

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('content impact', () => {
	it('links each authorized site to the exact selected input, and leaves unverified sites read-only', async () => {
		setLocale('en-US');
		vi.mocked(workflow.getContentImpact).mockResolvedValue([
			{ siteId: 'north', name: 'North', scope: 'platform', status: 'changed', currentDigest: digest,
				releaseId: 'old-release', canPreview: true, canDeploy: true },
			{ siteId: 'south', name: 'South', scope: 'platform', status: 'unknown', releaseId: 'older-release', canPreview: false, canDeploy: false }
		]);
		const fetch = vi.fn(async (path: string, init: RequestInit) => {
			if (path === '/api/v1/sites/north' && init.method === 'GET') {
				return Response.json({ siteId: 'north', kind: 'theme', role: 'editor', workspace: {
					themeEnabled: true, themeSelectable: true, buildable: true, deployable: true, hasCaddy: true
				} });
			}
			if (path === '/api/v1/sites/north/builds') {
				return init.method === 'POST' ? Response.json({ id: 'job' }) : Response.json({ builds: [] });
			}
			if (path === '/api/v1/sites/north/releases') return Response.json({ releases: [] });
			if (path === '/api/v1/sites/north/release') return Response.json({
				code: 'no_live_release', status: 404, title: 'No live release', type: 'about:blank'
			}, { status: 404, headers: { 'Content-Type': 'application/problem+json' } });
			throw new Error(`Unexpected request: ${init.method} ${path}`);
		});
		vi.stubGlobal('fetch', fetch);
		render(<MemoryRouter><ConfigProvider theme={{ token: { motion: false } }}><AntApp><Routes>
			<Route path="/" element={<ContentImpactAction target={platformContent} resource="posts" postId={postId} />} />
			<Route path="/sites/:siteId/releases" element={<SiteBoundary><SiteDeploymentPage /></SiteBoundary>} />
		</Routes></AntApp></ConfigProvider></MemoryRouter>);
		expect(workflow.getContentImpact).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole('button', { name: 'Affected sites' }));
		const north = await screen.findByRole('region', { name: 'North' });
		expect(within(north).getByText('Changes to deploy')).toBeTruthy();
		for (const [label, tab] of [['Build and preview', 'builds'], ['Deploy this content', 'tasks']]) {
			const link = within(north).getByRole('link', { name: label }) as HTMLAnchorElement;
			const href = new URL(link.href);
			expect(href.pathname).toBe('/sites/north/releases');
			expect(href.searchParams.get('tab')).toBe(tab);
			expect(workflow.parseContentTarget(href.searchParams)).toEqual({ resource: 'posts', scope: 'platform', digest, postId });
		}
		expect(within(screen.getByRole('region', { name: 'South' })).queryByRole('link', { name: 'Deploy this content' })).toBeNull();
		const south = screen.getByRole('region', { name: 'South' });
		expect(within(south).getByText('Live content unverified')).toBeTruthy();
		expect(within(south).getByText('older-release')).toBeTruthy();
		expect(workflow.getContentImpact).toHaveBeenCalledWith(platformContent, 'posts', postId, expect.any(AbortSignal));
		fireEvent.click(within(north).getByRole('link', { name: 'Build and preview' }));
		const build = await screen.findByRole('button', { name: 'New build' });
		await waitFor(() => expect(build.hasAttribute('disabled')).toBe(false));
		fireEvent.click(build);
		await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/v1/sites/north/builds', expect.objectContaining({
			method: 'POST',
			body: JSON.stringify({contentTarget: {resource:'posts', scope:'platform', digest, postId}})
		})));
	});

	it('keeps inspection available while withholding deployment of unsaved edits', async () => {
		setLocale('en-US');
		vi.mocked(workflow.getContentImpact).mockResolvedValue([
			{ siteId: 'north', name: 'North', scope: 'independent', status: 'current', currentDigest: digest,
				canPreview: true, canDeploy: true }
		]);
		render(<MemoryRouter><ConfigProvider theme={{ token: { motion: false } }}>
			<ContentImpactAction target="north" resource="friends" pendingChanges />
		</ConfigProvider></MemoryRouter>);
		fireEvent.click(screen.getByRole('button', { name: 'Affected sites' }));
		const north = await screen.findByRole('region', { name: 'North' });
		expect(within(north).getByRole('link', { name: 'North' })).toBeTruthy();
		expect(within(north).queryByRole('link', { name: 'Build and preview' })).toBeNull();
		expect(within(north).queryByRole('link', { name: 'Deploy this content' })).toBeNull();
		expect(screen.getByText('Save the current changes before previewing or deploying them.')).toBeTruthy();
	});

	it('distinguishes unguarded navigation from malformed, duplicate or partial input targets', () => {
		expect(workflow.parseContentTarget(new URLSearchParams('tab=versions'))).toBeUndefined();
		for (const raw of [
			'resource=posts', 'digest=', 'scope=platform', `resource=posts&scope=platform&digest=${'a'.repeat(64)}`,
			`resource=friends&scope=platform&digest=${digest}&postId=${postId}`,
			`resource=posts&scope=independent&digest=${digest}&scope=platform`,
			`resource=posts&scope=independent&digest=${digest}&postId=tech/old.md`
		]) expect(workflow.parseContentTarget(new URLSearchParams(raw))).toBeNull();
	});
});
