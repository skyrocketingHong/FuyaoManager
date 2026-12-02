import { useState, type Ref } from 'react';
import Icon from '../../../components/icons/Icon';
import type { ContentTarget } from '../../../lib/api/content';
import type { AlbumPhotoEntry } from '../../../lib/api/management';
import { t } from '../../../lib/i18n/index';
import { pickVariant, thumbnailUrl, type ThumbnailSize } from './albumPhoto';

/** A photo's generated derivative, or a neutral placeholder when none loads. */
export function AlbumThumbnail({
	target,
	photo,
	size,
	eager = false,
	imageRef
}: {
	target: ContentTarget;
	photo: AlbumPhotoEntry;
	size: ThumbnailSize;
	eager?: boolean;
	imageRef?: Ref<HTMLImageElement>;
}) {
	const url = thumbnailUrl(target, photo, size);
	const [failed, setFailed] = useState('');
	const available = url && failed !== url;
	const variant = pickVariant(photo, size);
	const detail = size === 'detail';
	return (
		<span className={`album-thumbnail album-thumbnail--${size}`}>
			{available ? (
				<img
					ref={imageRef}
					src={url}
					alt={detail ? photo.alt || photo.title || photo.filename : ''}
					width={variant?.width}
					height={variant?.height}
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
