// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { App as AntApp } from 'antd';
import { ApiError } from '../../../../../frontend/src/lib/api/client';
import * as content from '../../../../../frontend/src/lib/api/content';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import ModelSettings from '../../../../../frontend/src/pages/integrations/ModelSettings';

const sessionState = vi.hoisted(() => ({ snapshot: {} as object }));
vi.mock('../../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => sessionState.snapshot,
	loadSession: vi.fn()
}));
vi.mock('../../../../../frontend/src/lib/api/content', async (original) => ({
	...(await original<typeof content>()),
	getPlatformAI: vi.fn(),
	putPlatformAI: vi.fn(),
	testPlatformAI: vi.fn(),
	describePhoto: vi.fn(),
	draftPost: vi.fn()
}));

const stored: content.PlatformAI = { format: 'openai', baseUrl: 'https://api.example.com/v1', model: 'gpt-x', apiKeySet: true, digest: 'sha256:a' };
const mount = () =>
	render(
		<RouterProvider router={createMemoryRouter([{
			path: '/', element: <AntApp><ModelSettings /></AntApp>
		}])} />
	);
beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	setLocale('en-US');
	sessionState.snapshot = { status: 'authenticated', user: { id: 'admin', platformRole: 'admin' }, platformInitialized: true };
	vi.mocked(content.getPlatformAI).mockResolvedValue({ data: stored, etag: '"sha256:a"' });
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

it('shows the configured model to administrators and saves a changed model and a typed key', async () => {
	mount();
	const model = await screen.findByLabelText('Model name');
	expect((model as HTMLInputElement).value).toBe('gpt-x');
	expect((screen.getByLabelText('Base URL') as HTMLInputElement).value).toBe('https://api.example.com/v1');
	// The key is write-only: the field stays empty and only reports that one is stored.
	expect((screen.getByLabelText(/API key/) as HTMLInputElement).value).toBe('');
	expect(screen.getByText('Set')).toBeTruthy();
	expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(true);

	fireEvent.change(model, { target: { value: 'gpt-y' } });
	fireEvent.change(screen.getByLabelText(/API key/), { target: { value: 'sk-new' } });
	vi.mocked(content.putPlatformAI).mockResolvedValue({ ...stored, model: 'gpt-y', digest: 'sha256:b' });
	fireEvent.click(screen.getByRole('button', { name: /Save/ }));
	await waitFor(() => expect(content.putPlatformAI).toHaveBeenCalledTimes(1));
	expect(vi.mocked(content.putPlatformAI).mock.calls[0]).toEqual([
		{ format: 'openai', baseUrl: 'https://api.example.com/v1', model: 'gpt-y', apiKey: 'sk-new' },
		'"sha256:a"'
	]);
	await screen.findByText('Model access configuration saved.');
});

it('saves without the key when none was typed, so the stored key stays', async () => {
	mount();
	const model = await screen.findByLabelText('Model name');
	fireEvent.change(model, { target: { value: 'gpt-z' } });
	vi.mocked(content.putPlatformAI).mockResolvedValue({ ...stored, model: 'gpt-z', digest: 'sha256:c' });
	fireEvent.click(screen.getByRole('button', { name: /Save/ }));
	await waitFor(() => expect(content.putPlatformAI).toHaveBeenCalledTimes(1));
	expect(vi.mocked(content.putPlatformAI).mock.calls[0][0]).toEqual({
		format: 'openai',
		baseUrl: 'https://api.example.com/v1',
		model: 'gpt-z'
	});
});

it('keeps the form and offers a refresh after a conflicting save', async () => {
	mount();
	const model = await screen.findByLabelText('Model name');
	fireEvent.change(model, { target: { value: 'mine' } });
	vi.mocked(content.putPlatformAI).mockRejectedValue(new ApiError(412, 'precondition_failed', '', null));
	fireEvent.click(screen.getByRole('button', { name: /Save/ }));
	await screen.findByText('The settings changed on the server after you loaded them. Your edits are still in the form.');
	expect((model as HTMLInputElement).value).toBe('mine');
	fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
	await waitFor(() => expect(content.getPlatformAI).toHaveBeenCalledTimes(2));
});

it('stays hidden for accounts without the platform administrator role', async () => {
	sessionState.snapshot = { status: 'authenticated', user: { id: 'member', platformRole: 'member' }, platformInitialized: true };
	mount();
	await waitFor(() => expect(content.getPlatformAI).not.toHaveBeenCalled());
	expect(document.body.textContent).not.toContain('Model access');
});

it.each([
	['ai_response_invalid', 'The model service returned an unexpected response. Check the API format and base URL.'],
	['ai_unusable', 'The model returned no usable result.']
])('shows the saved model test failure for %s', async (code, message) => {
	vi.mocked(content.testPlatformAI).mockRejectedValue(new ApiError(502, code, '', null));
	mount();
	fireEvent.click(await screen.findByRole('button', { name: 'Test saved configuration' }));
	await screen.findByText(message);
	expect(content.testPlatformAI).toHaveBeenCalledWith('"sha256:a"');
});
