// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import AMapFrame, { type MapPosition } from '../../../../frontend/src/components/AMapFrame';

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

beforeEach(() => {
	vi.stubGlobal('MessageChannel', FakeChannel);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function connect(title: string) {
	const frame = screen.getByTitle<HTMLIFrameElement>(title);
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

test('isolates the picker and accepts valid coordinates only after the map is ready', () => {
	const onPick = vi.fn();
	render(<AMapFrame mode="pick" mapKey="browser-key" title="Picker" hint="Choose a point"
		className="picker" getCenter={() => [120, 30]} onPick={onPick} />);
	const { frame, send, channel, receive } = connect('Picker');

	expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
	expect(frame.getAttribute('src')).toBe('/_amap/frame.html');
	expect(frame.getAttribute('aria-hidden')).toBe('true');
	expect(send).toHaveBeenCalledExactlyOnceWith(
		{ type: 'init', key: 'browser-key', mode: 'pick', center: [120, 30] }, '*', [channel.port2]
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

test('updates the album markers in the existing frame and rejects old marker IDs', () => {
	const onMarker = vi.fn();
	const point = { id: 'new.jpg', position: [121, 31] as MapPosition, title: 'New' };
	const album = (points: typeof point[]) => (
		<AMapFrame mode="album" mapKey="browser-key" title="Photos" className="album" points={points} onMarker={onMarker} />
	);
	const { rerender } = render(album([{ ...point, id: 'old.jpg' }]));
	const { frame, channel, receive } = connect('Photos');
	receive({ type: 'ready' });

	rerender(album([point]));
	expect(screen.getByTitle('Photos')).toBe(frame);
	expect(channel.port1.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'points', points: [point] });
	receive({ type: 'marker', id: 'old.jpg' });
	receive({ type: 'marker', id: 'new.jpg' });
	expect(onMarker).toHaveBeenCalledExactlyOnceWith('new.jpg');

	receive({ type: 'failed' });
	expect(screen.queryByTitle('Photos')).toBeNull();
	expect(screen.getByRole('alert')).toBeDefined();
});

test('reports an unreachable map and releases its channel', () => {
	vi.useFakeTimers();
	render(<AMapFrame mode="album" mapKey="browser-key" title="Photos" className="album" points={[]} onMarker={vi.fn()} />);
	const { channel } = connect('Photos');
	act(() => vi.advanceTimersByTime(20_000));
	expect(screen.queryByTitle('Photos')).toBeNull();
	expect(screen.getByRole('alert')).toBeDefined();
	expect(channel.port1.close).toHaveBeenCalledOnce();
});
