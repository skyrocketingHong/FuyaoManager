/**
 * The album's photos with a recorded position on a map: one marker each,
 * fitted to the view. Clicking a marker opens that photo. The map loads
 * through the console's own
 * service proxy (lib/ui/amap); the panel says so when the browser key is
 * not configured or the SDK fails to load.
 */
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'antd';
import PageLoading from '../../../components/PageLoading';
import type { AlbumPhotoEntry } from '../../../lib/api/management';
import { t } from '../../../lib/i18n/index';
import { loadAMap, type AMapLike, type AMapMapView } from '../../../lib/ui/amap';
import { photoMapPosition } from './albumPhoto';

export default function AlbumMap({
	photos,
	mapKey,
	onSelect
}: {
	photos: AlbumPhotoEntry[];
	mapKey: string;
	onSelect: (photo: AlbumPhotoEntry) => void;
}) {
	const host = useRef<HTMLDivElement>(null);
	const view = useRef<AMapMapView | null>(null);
	const sdk = useRef<AMapLike | null>(null);
	const markers = useRef(new Map<string, unknown>());
	const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'unconfigured'>(mapKey ? 'loading' : 'unconfigured');

	// Load the SDK once, then create the view; markers follow the photos.
	useEffect(() => {
		let cancelled = false;
		if (!mapKey) {
			setState('unconfigured');
			return;
		}
		setState('loading');
		void loadAMap(mapKey).then((AMap) => {
			if (cancelled) return;
			if (!AMap || !host.current) {
				setState('failed');
				return;
			}
			sdk.current = AMap;
			try {
				view.current = new AMap.Map(host.current, { zoom: 11 });
			} catch {
				setState('failed');
				return;
			}
			setState('ready');
		});
		return () => {
			cancelled = true;
			view.current?.destroy?.();
			view.current = null;
			sdk.current = null;
			markers.current.clear();
		};
	}, [mapKey]);

	useEffect(() => {
		const AMap = sdk.current;
		const map = view.current;
		if (state !== 'ready' || !AMap?.Marker || !map) return;
		markers.current.clear();
		const added: unknown[] = [];
		for (const photo of photos) {
			const position = photoMapPosition(photo);
			if (!position) continue;
			const marker = new AMap.Marker({ position, title: photo.title || photo.filename });
			marker.on?.('click', () => onSelect(photo));
			markers.current.set(photo.filename, marker);
			added.push(marker);
		}
		map.add?.(added);
		if (added.length > 0) map.setFitView?.(null, false, [16, 16, 16, 16]);
		// onSelect is stable enough (a page callback); markers follow photos.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [state, photos]);

	return (
		<section className="album-map" aria-label={t('albums.map')}>
			{state === 'loading' && <PageLoading spec="section" />}
			{state === 'unconfigured' && <Alert type="info" showIcon title={t('albums.mapUnconfigured')} />}
			{state === 'failed' && (
				<Alert type="warning" showIcon title={t('footprints.mapUnavailable')} description={t('footprints.mapUnavailableBody')} />
			)}
			<div ref={host} hidden={state !== 'ready'} className="album-map-canvas" />
		</section>
	);
}
