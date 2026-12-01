'use strict';

function isPosition(position) {
	return Array.isArray(position) && position.length === 2 && Number.isFinite(position[0]) && Number.isFinite(position[1]);
}

function startMap(port, { key, mode, center, points: initialPoints }) {
	let map;
	let ready = false;
	let failed = false;
	let markers = [];
	let points = initialPoints;
	const send = (message) => port.postMessage(message);
	const resize = () => map.resize?.();
	const fail = () => {
		if (failed) return;
		failed = true;
		window.removeEventListener('resize', resize);
		send({ type: 'failed' });
		port.close();
	};

	const updateMarkers = () => {
		if (failed || !ready || mode !== 'album') return;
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
			fail();
		}
	};

	port.onmessage = ({ data }) => {
		if (data?.type !== 'points' || mode !== 'album') return;
		points = data.points;
		updateMarkers();
	};

	window._AMapSecurityConfig = { serviceHost: new URL('/_AMapService', location.href).href };
	const script = document.createElement('script');
	const source = new URL('https://webapi.amap.com/maps');
	source.searchParams.set('v', '2.0');
	source.searchParams.set('key', key);
	script.src = source.href;
	script.addEventListener('error', fail, { once: true });
	script.addEventListener('load', () => {
		try {
			const options = { zoom: 11 };
			if (mode === 'pick' && isPosition(center)) options.center = center;
			map = new window.AMap.Map(document.getElementById('map'), options);
			// Resize the map directly when the sandboxed viewport changes size.
			window.addEventListener('resize', resize);
			map.on('error', fail);
			if (mode === 'pick') {
				map.on('click', ({ lnglat }) => {
					const position = [lnglat.getLng(), lnglat.getLat()];
					if (!failed && isPosition(position)) send({ type: 'pick', position });
				});
			}
			map.on('complete', () => {
				if (ready || failed) return;
				ready = true;
				updateMarkers();
				if (!failed) send({ type: 'ready' });
			});
		} catch {
			fail();
		}
	}, { once: true });
	document.head.appendChild(script);
}

function receiveInit(event) {
	const { data, origin, ports, source } = event;
	// The frame has an opaque security origin. location.origin is the URL's origin.
	if (source !== parent || origin !== location.origin || ports.length !== 1 || data?.type !== 'init') return;
	if (typeof data.key !== 'string' || !data.key || (data.mode !== 'pick' && data.mode !== 'album')) return;
	window.removeEventListener('message', receiveInit);
	startMap(ports[0], data);
}

window.addEventListener('message', receiveInit);
