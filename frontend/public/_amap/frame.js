'use strict';

function isPosition(position) {
	return Array.isArray(position) && position.length === 2 && Number.isFinite(position[0]) && Number.isFinite(position[1]);
}

function createMap(sdk, container, options) {
	const dom = sdk.DomUtil;
	if (typeof dom?.watchSize !== 'function' || typeof dom.watchSize2 !== 'function') {
		return new sdk.Map(container, options);
	}
	// JS API 2.3.5.15 uses a nested iframe for watchSize. Its scroll sensor
	// tracks the same geometry without needing access to another Window.
	const original = dom.watchSize;
	try {
		dom.watchSize = dom.watchSize2;
		return new sdk.Map(container, options);
	} finally {
		dom.watchSize = original;
	}
}

function startMap(port, { key, ticket, mode, center, points: initialPoints }) {
	let map;
	let ready = false;
	let closed = false;
	let markers = [];
	let points = initialPoints;
	const send = (message) => port.postMessage(message);
	const resize = () => map.resize?.();
	const dispose = () => {
		if (closed) return;
		closed = true;
		window.removeEventListener('pagehide', onPageHide);
		window.removeEventListener('resize', resize);
		delete window.fuyaoAMapReady;
		port.onmessage = null;
		port.close();
		map?.destroy();
	};
	const onPageHide = (event) => {
		if (!event.persisted) dispose();
	};
	const fail = (reason) => {
		if (closed) return;
		send({ type: 'failed', reason });
		dispose();
	};
	window.addEventListener('pagehide', onPageHide);

	const updateMarkers = () => {
		if (closed || !ready || mode !== 'album') return;
		try {
			if (markers.length > 0) map.remove(markers);
			markers = [];
			for (const point of Array.isArray(points) ? points : []) {
				if (!point || typeof point.id !== 'string' || typeof point.title !== 'string' || !isPosition(point.position)) {
					continue;
				}
				const marker = new window.AMap.Marker({ position: point.position, title: point.title });
				marker.on('click', () => send({ type: 'marker', id: point.id }));
				markers.push(marker);
			}
			if (markers.length > 0) {
				map.add(markers);
				map.setFitView(null, false, [16, 16, 16, 16]);
			}
		} catch {
			fail('map');
		}
	};

	port.onmessage = ({ data }) => {
		if (data?.type !== 'points' || mode !== 'album') return;
		points = data.points;
		updateMarkers();
	};

	window._AMapSecurityConfig = { serviceHost: new URL('/_AMapService/frame/' + ticket, location.href).href };
	const script = document.createElement('script');
	const source = new URL('https://webapi.amap.com/maps');
	source.searchParams.set('v', '2.0');
	source.searchParams.set('key', key);
	source.searchParams.set('callback', 'fuyaoAMapReady');
	script.src = source.href;
	script.addEventListener('error', () => fail('script'), { once: true });
	script.addEventListener('load', () => {
		if (!window.AMap) fail('script');
	}, { once: true });
	window.fuyaoAMapReady = () => {
		if (closed || map) return;
		if (typeof window.AMap?.Map !== 'function') return fail('script');
		try {
			const options = { zoom: 11 };
			if (mode === 'pick' && isPosition(center)) options.center = center;
			map = createMap(window.AMap, document.getElementById('map'), options);
			// Resize the map directly when the sandboxed viewport changes size.
			if (typeof map.resize === 'function') window.addEventListener('resize', resize);
			map.on('error', () => fail('map'));
			if (mode === 'pick') {
				map.on('click', ({ lnglat }) => {
					const position = [lnglat.getLng(), lnglat.getLat()];
					if (!closed && isPosition(position)) send({ type: 'pick', position });
				});
			}
			map.on('complete', () => {
				if (ready || closed) return;
				ready = true;
				updateMarkers();
				if (!closed) send({ type: 'ready' });
			});
		} catch {
			fail('map');
		}
	};
	document.head.appendChild(script);
}

function receiveInit(event) {
	const { data, origin, ports, source } = event;
	// The frame has an opaque security origin. location.origin is the URL's origin.
	if (source !== parent || origin !== location.origin || ports.length !== 1 || data?.type !== 'init') return;
	if (typeof data.key !== 'string' || !data.key || (data.mode !== 'pick' && data.mode !== 'album')) return;
	if (typeof data.ticket !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(data.ticket)) return;
	window.removeEventListener('message', receiveInit);
	startMap(ports[0], data);
}

window.addEventListener('message', receiveInit);
