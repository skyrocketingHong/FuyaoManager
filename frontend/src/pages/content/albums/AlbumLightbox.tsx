import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { useLightboxContext } from '@ramka/react';
import * as Lightbox from '@ramka/react/lightbox';
import { surfaceDuration, surfaceEasing, surfaceFrame, type SurfaceInput } from '../../../lib/ui/anchorMotion';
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

function PhotoDetails({ photo, id, panelRef, inert }: {
	photo: AlbumPhotoEntry; id: string; panelRef: Ref<HTMLElement>; inert: boolean
}) {
	const facts = cameraFacts(photo);
	const position = facts.find((fact) => fact.label === 'position')?.value;
	const exposure = facts.filter(({ label }) => label !== 'position' && label !== 'altitude' && (label !== 'focal' || !photo.lensModel));
	const date = photoDate(photo);
	return (
		<section ref={panelRef} id={id} tabIndex={-1} inert={inert} className="photo-viewer-details" aria-label={t('albums.photoDetails')}>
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
	const detailsPanel = useRef<HTMLElement>(null);
	const infoButton = useRef<HTMLButtonElement>(null);
	const veil = useRef<HTMLDivElement>(null);
	const animation = useRef<Animation | undefined>(undefined);
	const contentMotion = useRef<Animation[]>([]);
	const input = useRef<SurfaceInput>('keyboard');
	const previousExpanded = useRef(false);
	const [leaving, setLeaving] = useState(false);
	const detailPresent = expanded || compact && leaving;

	function cancelDetailsMotion() {
		animation.current?.cancel();
		animation.current = undefined;
		contentMotion.current.forEach((motion) => motion.cancel());
		contentMotion.current = [];
	}

	function hideDetails() {
		setLeaving(typeof detailsPanel.current?.animate === 'function');
		setDetails(false);
		infoButton.current?.focus({ preventScroll: true });
	}

	useLayoutEffect(() => {
		if (expanded === previousExpanded.current) return;
		previousExpanded.current = expanded;
		const panel = detailsPanel.current;
		const control = infoButton.current;
		if (!compact || !panel || !control) return;
		if (expanded) panel.focus({ preventScroll: true });
		if (typeof panel.animate !== 'function') return;
		const displayed = animation.current ? panel.getBoundingClientRect() : undefined;
		const previousOpacity = animation.current ? getComputedStyle(panel).opacity : undefined;
		const veilOpacity = animation.current && veil.current ? getComputedStyle(veil.current).opacity : undefined;
		const parts = Array.from(panel.children);
		const opacities = contentMotion.current.length ? parts.map((part) => getComputedStyle(part).opacity) : [];
		cancelDetailsMotion();
		const source = control.getBoundingClientRect();
		const layout = panel.getBoundingClientRect();
		if (!source.width || !source.height || !layout.width || !layout.height) {
			setLeaving(false);
			return;
		}
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const delay = reduced ? 150 : surfaceDuration(input.current);
		const bounds = expanded ? [source, layout] : [layout, source];
		const frames = reduced
			? [{ opacity: previousOpacity || (expanded ? 0 : 1) }, { opacity: expanded ? 1 : 0 }]
			: [surfaceFrame(displayed ?? bounds[0], layout), surfaceFrame(bounds[1], layout)];
		const surface = panel.animate(frames, { duration: delay, easing: surfaceEasing, fill: 'both' });
		animation.current = surface;
		if (!reduced) {
			contentMotion.current = parts.map((part, index) => part.animate([
				{ opacity: opacities[index] ?? (expanded ? 0 : 1) }, { opacity: expanded ? 1 : 0 }
			], { delay: expanded ? delay / 2 : 0, duration: delay * (expanded ? 0.5 : 0.3), fill: 'both' }));
		}
		if (veil.current) contentMotion.current.push(veil.current.animate([
			{ opacity: veilOpacity || (expanded ? 0 : 1) }, { opacity: expanded ? 1 : 0 }
		], { duration: Math.min(150, delay), fill: 'both' }));
		contentMotion.current.forEach((motion) => { void motion.finished.catch(() => {}); });
		const finish = () => {
			if (animation.current !== surface) return;
			cancelDetailsMotion();
			setLeaving(false);
		};
		void surface.finished.then(finish, finish);
	}, [compact, expanded]);

	useLayoutEffect(() => {
		const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
		const settle = () => {
			cancelDetailsMotion();
			setLeaving(false);
		};
		const reduce = () => { if (preference.matches) settle(); };
		window.addEventListener('resize', settle);
		preference.addEventListener('change', reduce);
		return () => {
			window.removeEventListener('resize', settle);
			preference.removeEventListener('change', reduce);
			cancelDetailsMotion();
		};
	}, []);
	useLayoutEffect(() => {
		cancelDetailsMotion();
		previousExpanded.current = false;
		setDetails(false);
		setLeaving(false);
	}, [compact]);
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
						input.current = 'keyboard';
						hideDetails();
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
				{detailPresent && <div ref={veil} className="photo-viewer-veil" aria-hidden="true" inert={!expanded} onClick={hideDetails} />}
				{compact && <button ref={infoButton} type="button" className="photo-viewer-control photo-viewer-info" onClick={(event) => {
					const pointer = 'pointerType' in event.nativeEvent && event.nativeEvent.pointerType;
					input.current = event.detail === 0 ? 'keyboard' : pointer === 'mouse' ? 'mouse' : 'touch';
					if (expanded) hideDetails();
					else setDetails(true);
				}} aria-expanded={expanded} aria-controls={detailsId}><Icon name="info" size={16} />{t('albums.lightbox.details')}</button>}
				<div hidden={compact && !detailPresent}>
					<PhotoDetails panelRef={detailsPanel} inert={compact && !expanded} id={detailsId} photo={current} />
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
