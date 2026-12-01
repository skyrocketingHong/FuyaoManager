import { useState } from 'react';
import Icon from '../../../components/icons/Icon';
import type { ContentTarget } from '../../../lib/api/content';
import type { AlbumPhotoEntry } from '../../../lib/api/management';
import { t } from '../../../lib/i18n/index';
import { thumbnailUrl, type ThumbnailSize } from './albumPhoto';

/** A photo's generated derivative, or a neutral placeholder when none loads. */
export function AlbumThumbnail({
	target,
	photo,
	size,
	eager = false
}: {
	target: ContentTarget;
	photo: AlbumPhotoEntry;
	size: ThumbnailSize;
	eager?: boolean;
}) {
	const url = thumbnailUrl(target, photo, size);
	const [failed, setFailed] = useState('');
	const available = url && failed !== url;
	const detail = size === 'detail';
	return (
		<span className={`album-thumbnail album-thumbnail--${size}`}>
			{available ? (
				<img
					src={url}
					alt={detail ? photo.alt || photo.title || photo.filename : ''}
					width={photo.variants?.find((variant) => variant.path && failed !== variant.path)?.width}
					height={photo.variants?.find((variant) => variant.path && failed !== variant.path)?.height}
					loading={eager ? 'eager' : 'lazy'}
					decoding="async"
					onError={() => setFailed(url)}
				/>
			) : (
				<span className="album-thumbnail-empty" title={t('albums.noPreview')}>
					<Icon name="imageOff" size={size === 'row' ? 16 : 24} />
					{detail && t('albums.noPreview')}
				</span>
			)}
		</span>
	);
}
