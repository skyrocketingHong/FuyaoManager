// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import frameScript from '../../../../frontend/public/_amap/frame.js?raw';

const location = new URL('https://manager.example.test/_amap/frame.html');
const ticket = 'Example_frame-ticket_0123456789';

function openFrame(sdk?: object) {
	const frameDocument = document.implementation.createHTMLDocument();
	const container = frameDocument.createElement('div');
	container.id = 'map';
	frameDocument.body.appendChild(container);
	const frame = Object.assign(new EventTarget(), {
		AMap: sdk,
		fuyaoAMapReady: undefined as (() => void) | undefined,
		_AMapSecurityConfig: undefined as { serviceHost: string } | undefined
	});
	const parent = new EventTarget();
	const port = { postMessage: vi.fn(), close: vi.fn() };
	new Function('window', 'document', 'location', 'parent', frameScript)(frame, frameDocument, location, parent);
	const init = (value = ticket) => frame.dispatchEvent(Object.assign(new Event('message'), {
		source: parent, origin: location.origin, ports: [port],
		data: { type: 'init', key: 'browser-key', ticket: value, mode: 'pick', center: [120, 30] }
	}));
	const script = () => frameDocument.querySelector('script');
	const hide = (persisted: boolean) => frame.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }));
	return { frame, port, init, script, hide };
}

function mapSDK() {
	const events = new EventTarget();
	const disconnect = vi.fn();
	const nativeProbe = vi.fn(() => { throw new DOMException('Sandbox access violation', 'SecurityError'); });
	const scrollProbe = vi.fn(() => disconnect);
	const dom = { watchSize: nativeProbe as () => () => void, watchSize2: scrollProbe };
	const instance = {
		on: (type: string, fn: EventListener) => events.addEventListener(type, fn),
		destroy: vi.fn()
	};
	const construct = vi.fn(function () {
		const removeProbe = dom.watchSize();
		instance.destroy.mockImplementation(removeProbe);
		return instance;
	});
	return { sdk: { Map: construct, DomUtil: dom }, dom, events, instance, nativeProbe, scrollProbe, disconnect };
}

test('selects the SDK scroll sensor during construction and releases it when the frame is discarded', () => {
	const { sdk, dom, events, nativeProbe, scrollProbe, disconnect } = mapSDK();
	const { frame, init, script, hide, port } = openFrame(sdk);
	init();
	expect(frame._AMapSecurityConfig?.serviceHost).toBe(location.origin + '/_AMapService/frame/' + ticket);
	expect(script()?.src).toBe('https://webapi.amap.com/maps?v=2.0&key=browser-key&callback=fuyaoAMapReady');
	script()!.dispatchEvent(new Event('load'));
	expect(sdk.Map).not.toHaveBeenCalled();
	frame.fuyaoAMapReady!();
	frame.fuyaoAMapReady!();
	expect(sdk.Map).toHaveBeenCalledOnce();
	expect(scrollProbe).toHaveBeenCalledOnce();
	expect(nativeProbe).not.toHaveBeenCalled();
	expect(dom.watchSize).toBe(nativeProbe);
	events.dispatchEvent(new Event('complete'));
	expect(port.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'ready' });
	hide(true);
	expect(disconnect).not.toHaveBeenCalled();
	expect(port.close).not.toHaveBeenCalled();
	hide(false);
	hide(false);
	expect(disconnect).toHaveBeenCalledOnce();
	expect(port.close).toHaveBeenCalledOnce();
});

test('reports construction failures after restoring the original sensor', () => {
	const { sdk, dom, nativeProbe, scrollProbe } = mapSDK();
	scrollProbe.mockImplementation(() => { throw new Error('map renderer unavailable'); });
	const { init, frame, port } = openFrame(sdk);
	init();
	frame.fuyaoAMapReady!();
	expect(dom.watchSize).toBe(nativeProbe);
	expect(port.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'failed', reason: 'map' });
	expect(port.close).toHaveBeenCalledOnce();
});

test('supports an SDK with its own resize handling and stops it after a map error', () => {
	const events = new EventTarget();
	const resize = vi.fn();
	const destroy = vi.fn();
	class Map {
		on = (type: string, fn: EventListener) => events.addEventListener(type, fn);
		resize = resize;
		destroy = destroy;
	}
	const { init, script, port, frame } = openFrame({ Map });
	init();
	frame.fuyaoAMapReady!();
	script()!.dispatchEvent(new Event('load'));
	frame.dispatchEvent(new Event('resize'));
	expect(resize).toHaveBeenCalledOnce();
	events.dispatchEvent(new Event('error'));
	events.dispatchEvent(new Event('error'));
	frame.dispatchEvent(new Event('resize'));
	expect(resize).toHaveBeenCalledOnce();
	expect(destroy).toHaveBeenCalledOnce();
	expect(port.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'failed', reason: 'map' });
});

test.each(['error', 'load'])('reports a script failure for %s without a usable SDK', (event) => {
	const { init, script, port } = openFrame();
	init();
	script()!.dispatchEvent(new Event(event));
	expect(port.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'failed', reason: 'script' });
	expect(port.close).toHaveBeenCalledOnce();
});

test('rejects unsafe ticket paths and ignores a late load after teardown', () => {
	const { sdk } = mapSDK();
	const { init, script, port, hide, frame } = openFrame(sdk);
	for (const value of ['', '../admin', 'a/b', 'a%2Fb', 'overlong'.repeat(150)]) init(value);
	expect(script()).toBeNull();
	init();
	const delayedCallback = frame.fuyaoAMapReady!;
	hide(false);
	delayedCallback();
	expect(frame.fuyaoAMapReady).toBeUndefined();
	script()!.dispatchEvent(new Event('load'));
	expect(sdk.Map).not.toHaveBeenCalled();
	expect(port.postMessage).not.toHaveBeenCalled();
	expect(port.close).toHaveBeenCalledOnce();
});
