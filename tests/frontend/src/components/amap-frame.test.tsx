// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import AMapFrame, { type MapPosition } from '../../../../frontend/src/components/AMapFrame';
import { setLocale } from '../../../../frontend/src/lib/i18n/index';

class FakePort {
	onmessage: ((event: { data: unknown }) => void) | null = null;
	postMessage = vi.fn();
	close = vi.fn();
}

class FakeChannel {
	static current: FakeChannel;
	port1 = new FakePort();
	port2 = new FakePort();

	constructor() {
		FakeChannel.current = this;
	}
}

const issue = vi.fn<typeof fetch>();
function ticketResponse(ticket = 'test-ticket', expiresIn = 3600) {
	return Response.json({ ticket, expiresIn });
}

beforeEach(() => {
	setLocale('zh-CN');
	vi.stubGlobal('MessageChannel', FakeChannel);
	issue.mockReset().mockImplementation(async () => ticketResponse());
	vi.stubGlobal('fetch', issue);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

async function connect(title: string) {
	const frame = screen.queryByTitle<HTMLIFrameElement>(title) ?? await screen.findByTitle<HTMLIFrameElement>(title);
	const send = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {});
	fireEvent.load(frame);
	const channel = FakeChannel.current;
	return {
		frame,
		send,
		channel,
		receive(data: unknown) {
			act(() => channel.port1.onmessage?.({ data }));
		}
	};
}

test('isolates the picker and accepts valid coordinates only after the map is ready', async () => {
	const onPick = vi.fn();
	render(<AMapFrame mode="pick" mapKey="browser-key" title="Picker" hint="Choose a point"
		className="picker" getCenter={() => [120, 30]} onPick={onPick} />);
	const { frame, send, channel, receive } = await connect('Picker');

	expect(issue).toHaveBeenCalledExactlyOnceWith('/_AMapService/frame-ticket',
		expect.objectContaining({ method: 'POST', mode: 'same-origin' }));
	expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
	expect(frame.getAttribute('src')).toBe('/_amap/frame.html');
	expect(frame.getAttribute('aria-hidden')).toBe('true');
	expect(frame.parentElement?.querySelector('.loading-state--fill')).toBeTruthy();
	expect(send).toHaveBeenCalledExactlyOnceWith(
		{ type: 'init', key: 'browser-key', ticket: 'test-ticket', mode: 'pick', center: [120, 30] }, '*', [channel.port2]
	);
	receive({ type: 'pick', position: [121, 31] });
	expect(onPick).not.toHaveBeenCalled();

	receive({ type: 'ready' });
	expect(frame.hasAttribute('aria-hidden')).toBe(false);
	expect(screen.getByText('Choose a point')).toBeDefined();
	receive({ type: 'pick', position: [121, NaN] });
	receive({ type: 'pick', position: [121, 31] });
	expect(onPick).toHaveBeenCalledExactlyOnceWith([121, 31]);
});

test('updates the album markers in the existing frame and rejects old marker IDs', async () => {
	const onMarker = vi.fn();
	const point = { id: 'new.jpg', position: [121, 31] as MapPosition, title: 'New' };
	const album = (points: typeof point[]) => (
		<AMapFrame mode="album" mapKey="browser-key" title="Photos" className="album" points={points} onMarker={onMarker} />
	);
	const { rerender } = render(album([{ ...point, id: 'old.jpg' }]));
	const { frame, channel, receive } = await connect('Photos');
	receive({ type: 'ready' });

	rerender(album([point]));
	expect(screen.getByTitle('Photos')).toBe(frame);
	expect(channel.port1.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'points', points: [point] });
	receive({ type: 'marker', id: 'old.jpg' });
	receive({ type: 'marker', id: 'new.jpg' });
	expect(onMarker).toHaveBeenCalledExactlyOnceWith('new.jpg');

	receive({ type: 'failed' });
	expect(screen.queryByTitle('Photos')).toBeNull();
	expect(screen.getByRole('alert').textContent).toContain('未能完成地图初始化');
	fireEvent.click(screen.getByRole('button', { name: '重试' }));
	expect(await screen.findByTitle('Photos')).not.toBe(frame);
	expect(issue).toHaveBeenCalledTimes(2);
});

test.each([
	['script', '高德地图脚本加载失败'],
	['map', '高德地图在创建或绘制地图时出错']
])('shows the reported %s failure without picker instructions on the album map', async (reason, message) => {
	render(<AMapFrame mode="album" mapKey="browser-key" title="Photos" className="album" points={[]} onMarker={vi.fn()} />);
	const { receive } = await connect('Photos');
	receive({ type: 'failed', reason });
	const alert = screen.getByRole('alert');
	expect(alert.textContent).toContain(message);
	expect(alert.textContent).not.toContain('手动输入坐标');
	if (reason === 'map') expect(alert.textContent).not.toContain('Key');
});

test('explains how to pick coordinates without a configured key', () => {
	render(<AMapFrame mode="pick" mapKey="" title="Picker" hint="Choose a point" className="picker"
		getCenter={() => [120, 30]} onPick={vi.fn()} />);
	expect(screen.queryByTitle('Picker')).toBeNull();
	expect(issue).not.toHaveBeenCalled();
	const alert = screen.getByRole('alert');
	expect(alert.textContent).toContain('未配置高德地图浏览器 Key');
	expect(alert.textContent).toContain('手动输入坐标');
});

test('reports an unreachable map and releases its channel', async () => {
	vi.useFakeTimers();
	await act(async () => {
		render(<AMapFrame mode="album" mapKey="browser-key" title="Photos" className="album" points={[]} onMarker={vi.fn()} />);
	});
	const { channel } = await connect('Photos');
	act(() => vi.advanceTimersByTime(20_000));
	expect(screen.queryByTitle('Photos')).toBeNull();
	expect(screen.getByRole('alert').textContent).toContain('地图加载超时');
	expect(channel.port1.close).toHaveBeenCalledOnce();
});

test('reports a proxy error when the console cannot obtain a ticket', async () => {
	issue.mockResolvedValueOnce(new Response('', { status: 403 }));
	render(<AMapFrame mode="album" mapKey="browser-key" title="Photos" className="album" points={[]} onMarker={vi.fn()} />);
	expect((await screen.findByRole('alert')).textContent).toContain('地图代理的访问票据');
	expect(screen.queryByTitle('Photos')).toBeNull();
});

test.each(['timer', 'pageshow'])('renews an open map with current photo locations on %s', async (trigger) => {
	vi.useFakeTimers();
	issue.mockResolvedValueOnce(ticketResponse('original', 100)).mockResolvedValueOnce(ticketResponse('renewed', 100));
	const point = { id: 'new.jpg', title: 'New', position: [121, 31] as MapPosition };
	const album = (points: typeof point[]) =>
		<AMapFrame mode="album" mapKey="browser-key" title="Photos" className="album" points={points} onMarker={vi.fn()} />;
	const view = render(album([]));
	await act(async () => { await vi.advanceTimersByTimeAsync(0); });
	const first = await connect('Photos');
	first.receive({ type: 'ready' });
	view.rerender(album([point]));
	await act(async () => {
		if (trigger === 'timer') await vi.advanceTimersByTimeAsync(90_000);
		else {
			vi.setSystemTime(Date.now() + 101_000);
			window.dispatchEvent(new Event('pageshow'));
		}
	});
	const second = await connect('Photos');
	expect(issue).toHaveBeenCalledTimes(2);
	expect(first.channel.port1.close).toHaveBeenCalledOnce();
	expect(second.frame).not.toBe(first.frame);
	expect(second.send).toHaveBeenCalledWith(expect.objectContaining({ ticket: 'renewed', points: [point] }), '*', [second.channel.port2]);
});

test('discards late tickets after a key change and after unmount', async () => {
	let resolveFirst!: (response: Response) => void;
	let resolveSecond!: (response: Response) => void;
	issue.mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
		.mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve; }));
	const album = (mapKey: string) =>
		<AMapFrame mode="album" mapKey={mapKey} title="Photos" className="album" points={[]} onMarker={vi.fn()} />;
	const view = render(album('old'));
	expect(screen.queryByTitle('Photos')).toBeNull();
	view.rerender(album('new'));
	expect(issue.mock.calls[0][1]?.signal?.aborted).toBe(true);
	await act(async () => resolveFirst(ticketResponse('stale')));
	expect(screen.queryByTitle('Photos')).toBeNull();
	view.unmount();
	expect(issue.mock.calls[1][1]?.signal?.aborted).toBe(true);
	await act(async () => resolveSecond(ticketResponse('unused')));
	expect(screen.queryByTitle('Photos')).toBeNull();
});
