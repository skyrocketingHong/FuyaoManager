// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useAlbumUploads } from '../../../../../../frontend/src/pages/content/albums/AlbumUploads';
import { setLocale } from '../../../../../../frontend/src/lib/i18n';
import { api, setCsrfToken } from '../../../../../../frontend/src/lib/api/client';
import { getAlbumUpload, processAlbums, uploadAlbumPhoto } from '../../../../../../frontend/src/lib/api/management';

vi.mock('../../../../../../frontend/src/lib/session', () => ({ sessionSnapshot: () => ({ user: { id: 'actor' } }) }));
vi.mock('../../../../../../frontend/src/lib/api/management', () => ({
	getAlbumUpload: vi.fn(), processAlbums: vi.fn(), uploadAlbumPhoto: vi.fn()
}));

const file = new File(['photo'], 'image.png', { type: 'image/png' });
const changed = vi.fn();
const uploadId = '12345678-aaaa-4274-9123-123456789abc';
const key = JSON.stringify(['album-uploads', 'actor', 'site']);
function Queue({ target = 'site' }: { target?: string }) {
	const queue = useAlbumUploads(target, false, changed);
	return <div {...queue.dropHandlers}>
		<button onClick={() => queue.add([file])}>Add</button>
		{queue.panel}
	</div>;
}
beforeEach(() => {
	setLocale('en-US');
	vi.resetAllMocks();
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	setCsrfToken(null);
	sessionStorage.clear();
});

it('limits simultaneous transfers, detects duplicate metadata, checks formats and cancels individual files', async () => {
	vi.mocked(uploadAlbumPhoto).mockImplementation(() => new Promise(() => {}));
	vi.mocked(getAlbumUpload).mockResolvedValue({ tasks: [] });
	render(<Queue />);
	const files = [file, file, new File(['x'], 'bad.txt'), new File(['y'], '2.jpg'), new File(['z'], '3.jpg')];
	fireEvent.drop(screen.getByText('Add'), { dataTransfer: { files, types: ['Files'] } });
	expect(uploadAlbumPhoto).toHaveBeenCalledTimes(2);
	expect(screen.getByText(/already in the queue/)).toBeTruthy();
	expect(screen.getByText(/JPEG, PNG/)).toBeTruthy();
	const options = vi.mocked(uploadAlbumPhoto).mock.calls[0][2]!;
	act(() => options.onProgress(36));
	expect(screen.getByText('Uploading 36%')).toBeTruthy();
	fireEvent.click(screen.getAllByText('Cancel')[0]);
	expect(options.signal.aborted).toBe(true);
	await screen.findByText('Unconfirmed');
	await waitFor(() => expect(uploadAlbumPhoto).toHaveBeenCalledTimes(3));
	expect(getAlbumUpload).toHaveBeenCalledWith('site', options.uploadId, expect.any(AbortSignal));
});

it('recovers a stored original after losing the upload response and retries only the failed index', async () => {
	vi.mocked(uploadAlbumPhoto).mockRejectedValue(new TypeError('network'));
	vi.mocked(getAlbumUpload).mockResolvedValue({ tasks: [], receipt: { path: 'original' } });
	vi.mocked(processAlbums).mockResolvedValue({ taskId: 'second' });
	const view = render(<Queue />);
	fireEvent.click(screen.getByText('Add'));
	fireEvent.click(await screen.findByText('Retry'));
	await screen.findByText('Received');
	expect(uploadAlbumPhoto).toHaveBeenCalledTimes(1);
	expect(processAlbums).toHaveBeenCalledWith('site');
	expect(sessionStorage.getItem(key)).toContain('second');
	expect(sessionStorage.getItem(key)).not.toContain(file.name);
	view.unmount();
	render(<Queue target="other" />);
	expect(getAlbumUpload).toHaveBeenCalledTimes(1);
	vi.mocked(getAlbumUpload).mockResolvedValue({
		receipt: { path: 'original', taskId: 'first' },
		tasks: [{ id: 'second', kind: 'album-index', status: 'succeeded', createdAt: '' }]
	});
	render(<Queue />);
	await screen.findByText('Processed');
	expect(uploadAlbumPhoto).toHaveBeenCalledTimes(1);
	expect(sessionStorage.getItem(key)).toBeNull();
});

it('never replays a file until a successful empty receipt check and uses the same id', async () => {
	vi.mocked(uploadAlbumPhoto).mockRejectedValueOnce(new TypeError('network'))
		.mockResolvedValueOnce({ path: 'original', taskId: 'task' });
	vi.mocked(getAlbumUpload).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue({ tasks: [] });
	render(<Queue />);
	fireEvent.click(screen.getByText('Add'));
	fireEvent.click(await screen.findByText('Retry'));
	await screen.findByText('Retry');
	expect(uploadAlbumPhoto).toHaveBeenCalledTimes(1);
	fireEvent.click(screen.getByText('Retry'));
	await screen.findByText('Received');
	expect(vi.mocked(uploadAlbumPhoto).mock.calls.map(call => call[2]?.uploadId)).toEqual([
		expect.any(String), vi.mocked(uploadAlbumPhoto).mock.calls[0][2]!.uploadId
	]);
});

it('does not claim success from a different task after refresh', async () => {
	sessionStorage.setItem(key, JSON.stringify([{ id: uploadId, taskId: 'missing' }]));
	vi.mocked(getAlbumUpload).mockResolvedValue({
		receipt: { path: 'original', taskId: 'missing' },
		tasks: [{ id: 'other', status: 'succeeded', createdAt: '', kind: 'album-index' }]
	});
	render(<Queue />);
	await screen.findByText('Unconfirmed');
	expect(uploadAlbumPhoto).not.toHaveBeenCalled();
	expect(processAlbums).not.toHaveBeenCalled();
});

it('uses the common CSRF and problem handling with progress, cancellation and same-origin gating', async () => {
	const progress = vi.fn();
	const setHeader = vi.fn();
	let request: XMLHttpRequest;
	vi.stubGlobal('XMLHttpRequest', class {
		upload = {};
		status = 403;
		responseText = '{"code":"forbidden"}';
		open() { request = this as unknown as XMLHttpRequest; }
		send() {}
		abort() { request.onabort!(new ProgressEvent('abort') as ProgressEvent<XMLHttpRequestEventTarget>); }
		setRequestHeader = setHeader;
		getResponseHeader() { return null; }
	});
	setCsrfToken('token');
	const options = { multipart: true, body: new FormData(), onProgress: progress };
	await expect(api('POST', 'https://external.example/upload', options)).rejects.toThrow('same-origin');
	const result = api('POST', '/api/v1/content/albums/photos', options);
	expect(setHeader).toHaveBeenCalledWith('X-CSRF-Token', 'token');
	request!.upload.onprogress!.call(request!, new ProgressEvent('progress',
		{ lengthComputable: true, loaded: 1, total: 4 }) as ProgressEvent<XMLHttpRequestEventTarget>);
	expect(progress).toHaveBeenCalledWith(25);
	request!.onload!(new ProgressEvent('load') as ProgressEvent<XMLHttpRequestEventTarget>);
	await expect(result).rejects.toMatchObject({ status: 403, code: 'forbidden' });
	const controller = new AbortController();
	const pending = api('POST', '/api/v1/content/albums/photos', { ...options, signal: controller.signal });
	controller.abort();
	await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});
