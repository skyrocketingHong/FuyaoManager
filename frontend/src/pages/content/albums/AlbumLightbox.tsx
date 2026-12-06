import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLightboxContext } from '@ramka/react';
import * as Lightbox from '@ramka/react/lightbox';
import Icon from '../../../components/icons/Icon';
import type { ContentTarget } from '../../../lib/api/content';
import { getAlbumThumbnailUrl, type AlbumPhotoEntry } from '../../../lib/api/management';
import { t } from '../../../lib/i18n/index';
import { themeSnapshot } from '../../../lib/theme';
import { AlbumThumbnail } from './AlbumThumbnail';
import { cameraFacts, photoDate, photoId, pickVariant } from './albumPhoto';
import cameraSymbols from './camera-facts.svg?no-inline';
import './lightbox.css';

type Gallery = { photos: AlbumPhotoEntry[]; target: ContentTarget };
const compactQuery = '(max-width: 700px)';

function photoName(photo: AlbumPhotoEntry) {
	return photo.title || photoId(photo);
}

function itemId(photo: AlbumPhotoEntry) {
	return photo.uuid || photo.filename;
}

export function AlbumLightboxTrigger({ photo, target }: { photo: AlbumPhotoEntry; target: ContentTarget }) {
	const label = t('albums.lightbox.open', { photo: photoName(photo) });
	return (
		<Lightbox.Trigger itemId={itemId(photo)} className="album-lightbox-trigger" aria-label={label} title={label}>
			{({ imageRef }) => <AlbumThumbnail imageRef={imageRef} target={target} photo={photo} size="row" />}
		</Lightbox.Trigger>
	);
}

function FullPhoto({ photo, target }: { photo: AlbumPhotoEntry; target: ContentTarget }) {
	const variant = pickVariant(photo, 'fullscreen');
	const src = variant?.path ? getAlbumThumbnailUrl(target, variant.path) : '';
	const [failed, setFailed] = useState('');
	if (!src || failed === src) {
		return <div className="photo-viewer-empty" role="status"><Icon name="imageOff" size={28} />{t('albums.lightbox.unavailable')}</div>;
	}
	return (
		<Lightbox.Zoom>
			<Lightbox.Media className="photo-viewer-media" width={variant?.width || photo.width} height={variant?.height || photo.height}>
				<img src={src} alt={photo.alt || photoName(photo)} decoding="async" draggable={false} onError={() => setFailed(src)} />
			</Lightbox.Media>
		</Lightbox.Zoom>
	);
}

function FactSymbol({ name }: { name: string }) {
	return <svg aria-hidden="true" focusable="false" className="photo-viewer-symbol"><use href={cameraSymbols + '#' + name} /></svg>;
}

function PhotoDetails({ photo, id }: { photo: AlbumPhotoEntry; id: string }) {
	const facts = cameraFacts(photo);
	const position = facts.find((fact) => fact.label === 'position')?.value;
	const exposure = facts.filter(({ label }) => label !== 'position' && label !== 'altitude' && (label !== 'focal' || !photo.lensModel));
	const date = photoDate(photo);
	return (
		<section id={id} className="photo-viewer-details" aria-label={t('albums.photoDetails')}>
			<div className="photo-viewer-caption">
				<strong>{photoName(photo)}</strong>
				{(position || date) && (
					<div className="photo-viewer-byline">
						{position && <span><FactSymbol name="pin" />{position}</span>}
						{date && <time dateTime={date}><FactSymbol name="date" />{date}</time>}
					</div>
				)}
			</div>
			{exposure.length > 0 && (
				<dl className="photo-viewer-facts">
					{exposure.map(({ label, value }) => (
						<div key={label} data-fact={label} title={t(`albums.fact.${label}`)}>
							<dt><FactSymbol name={label === 'focal' ? 'lens' : label} /><span className="sr-only">{t(`albums.fact.${label}`)}</span></dt>
							<dd>{label === 'iso' ? photo.iso : value}</dd>
						</div>
					))}
				</dl>
			)}
		</section>
	);
}

function Viewer({ photos, target, compact }: Gallery & { compact: boolean }) {
	const { activeIndex } = useLightboxContext();
	const current = photos[activeIndex];
	const [dark, setDark] = useState(() => themeSnapshot().dark);
	const [details, setDetails] = useState(false);
	const expanded = compact && details;
	const detailsId = useId();
	const strip = useRef<HTMLDivElement>(null);
	useEffect(() => { setDetails(false); }, [compact]);
	useEffect(() => {
		strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'center', inline: 'center', behavior: 'instant' });
	}, [activeIndex, compact]);
	if (!current) return null;

	return (
		<div className="photo-viewer" data-tone={dark ? 'dark' : 'light'}>
			<Lightbox.Backdrop className="photo-viewer-backdrop" />
			<Lightbox.Content className="photo-viewer-frame" aria-label={t('albums.lightbox.title')} data-details={expanded || undefined}
				pullToClose={!expanded}
				onKeyDownCapture={(event) => {
					if (expanded && event.key === 'Escape') {
						event.preventDefault();
						event.stopPropagation();
						setDetails(false);
					}
				}}>
				<Lightbox.Stage className="photo-viewer-stage" inert={expanded}>
					<Lightbox.Slides className="photo-viewer-slides" aria-label={t('nav.albums')}>
						{photos.map((photo, index) => (
							<Lightbox.Slide key={itemId(photo)} className="photo-viewer-slide">
								<Lightbox.Item itemId={itemId(photo)} index={index} aria-label={photoName(photo)}>
									<FullPhoto target={target} photo={photo} />
								</Lightbox.Item>
							</Lightbox.Slide>
						))}
					</Lightbox.Slides>
				</Lightbox.Stage>
				<button type="button" className="photo-viewer-control photo-viewer-tone" inert={expanded}
					aria-label={t(dark ? 'albums.lightbox.light' : 'albums.lightbox.dark')} onClick={() => setDark(!dark)}>
					<Icon name={dark ? 'sun' : 'moon'} size={20} />
				</button>
				<Lightbox.Close className="photo-viewer-control photo-viewer-close" aria-label={t('admin.close')} inert={expanded}><Icon name="x" size={20} /></Lightbox.Close>
				{photos.length > 1 && (
					<>
						<div className="photo-viewer-reel" inert={expanded}>
							<Lightbox.ThumbnailGroup className="photo-viewer-thumbnails" ref={strip} aria-label={t('albums.lightbox.thumbnails')}
								aria-orientation={compact ? 'horizontal' : 'vertical'}>
								{photos.map((photo, index) => (
									<Lightbox.Thumbnail key={itemId(photo)} index={index} aria-label={photoName(photo)}>
										<AlbumThumbnail target={target} photo={photo} size="row" />
									</Lightbox.Thumbnail>
								))}
							</Lightbox.ThumbnailGroup>
						</div>
						{!compact && <div className="photo-viewer-nav">
							<Lightbox.Previous className="photo-viewer-control" aria-label={t('albums.lightbox.previous')}><Icon name="arrowUp" size={19} /></Lightbox.Previous>
							<Lightbox.Next className="photo-viewer-control" aria-label={t('albums.lightbox.next')}><Icon name="arrowDown" size={19} /></Lightbox.Next>
						</div>}
					</>
				)}
				{expanded && <div className="photo-viewer-veil" aria-hidden="true" onClick={() => setDetails(false)} />}
				{compact && <button type="button" className="photo-viewer-control photo-viewer-info" onClick={() => setDetails(!details)}
					aria-expanded={expanded} aria-controls={detailsId}><Icon name="info" size={16} />{t('albums.lightbox.details')}</button>}
				<div hidden={compact && !details}>
					<PhotoDetails id={detailsId} photo={current} />
				</div>
			</Lightbox.Content>
		</div>
	);
}

export function AlbumLightbox({ photos, target, children }: Gallery & { children: ReactNode }) {
	const ids = useMemo(() => photos.map(itemId), [photos]);
	const [compact, setCompact] = useState(() => window.matchMedia(compactQuery).matches);
	useEffect(() => {
		const query = window.matchMedia(compactQuery);
		const changed = () => setCompact(query.matches);
		query.addEventListener('change', changed);
		return () => query.removeEventListener('change', changed);
	}, []);
	return (
		<Lightbox.Root itemIds={ids} viewTransition={compact ? 'spring' : 'snappy'}
			scrollTriggerIntoView={typeof Element.prototype.scrollIntoView === 'function' ? [
				{ type: 'onChange', behavior: 'instant' },
				{ type: 'onOpenComplete', behavior: 'instant' }
			] : undefined}>
			{children}
			<Lightbox.Portal><Viewer photos={photos} target={target} compact={compact} /></Lightbox.Portal>
		</Lightbox.Root>
	);
}
