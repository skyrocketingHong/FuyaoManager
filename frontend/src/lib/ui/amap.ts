/**
 * The AMap browser SDK as the console uses it. The console always loads
 * the map through its own same-origin service proxy: the backend forwards
 * the SDK's REST, style and vector requests to AMap and adds the stored
 * security code, so the browser never handles the code and the console's
 * content security policy needs no AMap data source. The SDK reads its
 * security config once, at script load, so the proxy is the only mode.
 */

export interface AMapLngLat {
	getLng(): number;
	getLat(): number;
}

export interface AMapMapView {
	on: (event: string, callback: (event: { lnglat: AMapLngLat }) => void) => void;
	destroy?: () => void;
	/** Adds a marker and returns it; `setFitView` may take markers to fit. */
	add?: (overlay: unknown | unknown[]) => unknown;
	setFitView?: (overlays?: unknown[] | null, immediately?: boolean, avoid?: number[], maxZoom?: number) => void;
	setZoomAndCenter?: (zoom: number, center: [number, number]) => void;
}

export interface AMapMarkerInstance {
	/** Registers a listener on the marker; the event carries its position. */
	on?: (event: 'click', callback: (event: { lnglat: AMapLngLat }) => void) => void;
}

export interface AMapLike {
	Map: new (host: HTMLElement, options?: Record<string, unknown>) => AMapMapView;
	Marker?: new (options: { position: [number, number]; title?: string; label?: { content: string; direction: string } }) => AMapMarkerInstance;
}

declare global {
	interface Window {
		AMap?: AMapLike;
		_AMapSecurityConfig?: { serviceHost?: string; securityJsCode?: string };
	}
}

const serviceHost = `${window.location.origin}/_AMapService`;
let loading: Promise<AMapLike | null> | undefined;

/**
 * Loads the SDK once for the page and resolves it, or null when the script
 * fails to load (offline, a key the SDK rejects, or a blocked request).
 * key is the AMap browser key; the first caller's key is the one loaded.
 */
export function loadAMap(key: string): Promise<AMapLike | null> {
	if (!key) return Promise.resolve(null);
	if (loading) return loading;
	loading = new Promise<AMapLike | null>((resolve) => {
		window._AMapSecurityConfig = { serviceHost };
		const settle = () => resolve(window.AMap ?? null);
		const existing = document.querySelector<HTMLScriptElement>('script[data-amap-key]');
		if (existing) {
			existing.addEventListener('load', settle);
			existing.addEventListener('error', () => resolve(null));
			if (window.AMap) settle();
			return;
		}
		const script = document.createElement('script');
		script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`;
		script.async = true;
		script.dataset.amapKey = key;
		script.addEventListener('load', settle);
		script.addEventListener('error', () => resolve(null));
		document.head.appendChild(script);
	});
	return loading;
}
