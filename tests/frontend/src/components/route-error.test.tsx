// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import RouteErrorPage from '../../../../frontend/src/components/RouteErrorPage';
import { setLocale } from '../../../../frontend/src/lib/i18n/index';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('offers recovery instead of rendering an exception stack', async () => {
	setLocale('en-US');
	vi.spyOn(console, 'error').mockImplementation(() => {});
	function AppPage() {
		if (useLocation().pathname === '/broken') throw new Error('private exception detail');
		return <div>Recovered workspace</div>;
	}
	const router = createMemoryRouter(
		[{ path: '*', element: <AppPage />, errorElement: <RouteErrorPage /> }],
		{ initialEntries: ['/broken'] }
	);
	render(<ConfigProvider><RouterProvider router={router} /></ConfigProvider>);
	expect(await screen.findByText('This page could not be displayed')).toBeDefined();
	expect(screen.getByRole('button', { name: 'Reload page' })).toBeDefined();
	const home = screen.getByRole('link', { name: 'Website management' });
	expect(home.getAttribute('href')).toBe('/sites');
	expect(screen.queryByText(/private exception detail|Unexpected Application Error/)).toBeNull();
	expect(document.title).toBe('Fuyao Manager - This page could not be displayed');
	fireEvent.click(home);
	expect(await screen.findByText('Recovered workspace')).toBeDefined();
});
