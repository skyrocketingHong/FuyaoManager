import { useMemo } from 'react';
import { Alert } from 'antd';
import AMapFrame from '../../../components/AMapFrame';
import { ContentMapKey } from '../../../components/ContentScopeProvider';
import type { AlbumPhotoEntry } from '../../../lib/api/management';
import { t } from '../../../lib/i18n/index';
import { photoMapPosition } from './albumPhoto';

export default function AlbumMap({
	photos,
	onSelect
}: {
	photos: AlbumPhotoEntry[];
	onSelect: (photo: AlbumPhotoEntry) => void;
}) {
	const points = useMemo(() => photos.flatMap((photo) => {
		const position = photoMapPosition(photo);
		return position ? [{ id: photo.filename, position, title: photo.title || photo.filename }] : [];
	}), [photos]);

	return (
		<section className="album-map" aria-label={t('albums.map')}>
			<ContentMapKey>{(mapKey) => mapKey ? (
				<AMapFrame
					mode="album"
					mapKey={mapKey}
					title={t('albums.map')}
					className="album-map-canvas"
					points={points}
					onMarker={(id) => {
						const photo = photos.find((item) => item.filename === id);
						if (photo) onSelect(photo);
					}}
				/>
			) : <Alert type="info" showIcon title={t('albums.mapUnconfigured')} />}</ContentMapKey>
		</section>
	);
}
