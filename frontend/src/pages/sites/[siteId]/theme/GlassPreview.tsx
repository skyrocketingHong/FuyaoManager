/** Local-only stage. The renderer sees the same cropped pixels as the viewer. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Segmented, Select } from 'antd';
import { t } from '../../../../lib/i18n';
import type { GlassConfig } from '../../../../lib/themes/glass/glassConfig';
import {
	chooseInk,
	createRenderer,
	resetGlass,
	snapshot,
	type GlassBackend,
	type GlassSurface
} from '../../../../lib/themes/glass/glassRenderer';
import { sampleGlass } from '../../../../lib/themes/glass/glassMaterial';
import '../../../../lib/themes/glass/glass.css';

const backgrounds = ['ribbons', 'solid', 'mosaic'] as const;
type Background = (typeof backgrounds)[number] | 'file';

function draw(
	ctx: CanvasRenderingContext2D,
	kind: Background,
	dark: boolean,
	time: number,
	media?: HTMLImageElement | HTMLVideoElement
) {
	const { width: w, height: h } = ctx.canvas;
	ctx.fillStyle = dark ? '#152031' : '#e6edf7';
	ctx.fillRect(0, 0, w, h);
	if (kind === 'file' && media) {
		const [mw, mh] =
			media instanceof HTMLVideoElement
				? [media.videoWidth, media.videoHeight]
				: [media.naturalWidth, media.naturalHeight];
		if (!mw || !mh) return;
		const scale = Math.max(w / mw, h / mh);
		ctx.drawImage(media, (w - mw * scale) / 2, (h - mh * scale) / 2, mw * scale, mh * scale);
	} else if (kind === 'mosaic') {
		const side = Math.ceil(w / 12);
		for (let x = 0; x < w; x += side)
			for (let y = 0; y < h; y += side) {
				const a = Math.sin((2 * x) / side + y / side + time / 1500);
				ctx.fillStyle = 'hsl(' + (212 + 70 * a) + ' 64% ' + ((dark ? 30 : 68) + 16 * a) + '%)';
				ctx.fillRect(x, y, side, side);
			}
	} else if (kind === 'ribbons') {
		const palette = dark
			? ['#122348', '#264c8a', '#815283', '#c67a72', '#101639']
			: ['#8ae2ee', '#448ae3', '#b9a2e6', '#ffb290', '#fbebd4'];
		for (let i = 0; i < 5; i++) {
			const y = ((i - 1) * h) / 4;
			const grad = ctx.createLinearGradient(0, y, w, y + h / 2);
			grad.addColorStop(0, palette[i]);
			grad.addColorStop(0.6, palette[(i + 1) % 5]);
			grad.addColorStop(1, palette[(i + 2) % 5]);
			ctx.fillStyle = grad;
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.bezierCurveTo(0.48 * w, y + 0.52 * h, 0.6 * w, y - 0.44 * h, w, y + 0.04 * h);
			ctx.lineTo(w, h);
			ctx.lineTo(0, h);
			ctx.fill();
		}
	}
}

export default function GlassPreview({ config, dark }: { config: GlassConfig; dark: boolean }) {
	const [mobile, setMobile] = useState(false);
	const [file, setFile] = useState<File>();
	const [background, setBackground] = useState<Background>('ribbons');
	const [backend, setBackend] = useState<GlassBackend>('static');
	const [failed, setFailed] = useState(false);
	const [paused, setPaused] = useState(false);
	const stage = useRef<HTMLDivElement>(null);
	const picker = useRef<HTMLInputElement>(null);
	const drag = useRef<{ x: number; y: number } | null>(null);
	const settings = useRef({ config, dark, paused });
	const playback = useRef<() => void>(() => {});
	const invalidate = useRef<() => void>(() => {});
	useLayoutEffect(() => {
		settings.current = { config, dark, paused };
		invalidate.current();
	}, [config, dark, paused]);
	useEffect(() => {
		playback.current();
	}, [paused]);
	useEffect(() => {
		const root = stage.current!;
		const [source, overlay] = root.querySelectorAll('canvas');
		const surfaces: GlassSurface[] = Array.from(
			root.querySelectorAll<HTMLElement>('[data-sample]'),
			(node) => ({ node })
		);
		const reduced = matchMedia('(prefers-reduced-motion: reduce)');
		const solid = matchMedia(
			'(prefers-reduced-transparency: reduce), (forced-colors: active), (prefers-contrast: more)'
		);
		let frame = 0,
			active = true,
			last = 0,
			elapsed = 0;
		let media: HTMLVideoElement | HTMLImageElement | undefined;
		let url: string | undefined;
		const renderer = createRenderer(overlay, schedule);
		function schedule() {
			if (active && !frame && !document.hidden) frame = requestAnimationFrame(render);
		}
		function render(now: number) {
			frame = 0;
			if (!active || document.hidden) return;
			const { config, dark, paused } = settings.current;
			const w = root.clientWidth,
				h = root.clientHeight;
			if (!w || !h) return;
			const ctx = source.getContext('2d');
			if (!ctx) return;
			const animate =
				!paused &&
				!reduced.matches &&
				(background === 'mosaic' || (media instanceof HTMLVideoElement && !media.paused));
			if (animate) schedule();
			if (animate && now - last < 32) return;
			if (animate) elapsed += Math.min(now - last, 100);
			last = now;
			if (source.width !== w || source.height !== h) {
				source.width = w;
				source.height = h;
			}
			draw(ctx, background, dark, elapsed, media);
			const scene = solid.matches ? undefined : snapshot(source);
			for (const surface of surfaces) {
				const rect = surface.node.getBoundingClientRect();
				const live = surface.node.dataset.sample === 'live';
				const sample = !live && scene ? sampleGlass(scene.pixels, rect, scene.bounds) : undefined;
				surface.lightInk = chooseInk(config, dark, sample?.luminance, surface.lightInk);
				renderer.paint(surface, rect, config, surface.lightInk, sample, !live, solid.matches);
			}
			const mode = renderer.finish(scene, config, true);
			setBackend(solid.matches ? 'static' : mode);
		}
		function motion() {
			if (media instanceof HTMLVideoElement) {
				if (settings.current.paused || document.hidden || reduced.matches) media.pause();
				else
					void media.play().catch(() => {
						if (active && !document.hidden && !settings.current.paused && !reduced.matches)
							setFailed(true);
					});
			}
			schedule();
		}
		setFailed(false);
		if (background === 'file' && file) {
			url = URL.createObjectURL(file);
			if (file.type.startsWith('video/')) {
				media = document.createElement('video');
				media.muted = true;
				media.loop = true;
				media.playsInline = true;
				media.onloadeddata = motion;
			} else {
				media = new Image();
				media.onload = schedule;
			}
			media.onerror = () => {
				if (active) setFailed(true);
			};
			media.src = url;
		}
		playback.current = motion;
		invalidate.current = schedule;
		const resize = new ResizeObserver(() => {
			const node = root.querySelector<HTMLElement>('.glass-move');
			if (node?.style.left) position(node, node.offsetLeft, node.offsetTop);
			schedule();
		});
		resize.observe(root);
		for (const { node } of surfaces) resize.observe(node);
		reduced.addEventListener('change', motion);
		solid.addEventListener('change', schedule);
		document.addEventListener('visibilitychange', motion);
		schedule();
		return () => {
			active = false;
			playback.current = () => {};
			invalidate.current = () => {};
			cancelAnimationFrame(frame);
			resize.disconnect();
			reduced.removeEventListener('change', motion);
			solid.removeEventListener('change', schedule);
			document.removeEventListener('visibilitychange', motion);
			if (media) {
				media.onerror = null;
				media.onload = null;
				if (media instanceof HTMLVideoElement) {
					media.onloadeddata = null;
					media.pause();
				}
				media.removeAttribute('src');
			}
			if (url) URL.revokeObjectURL(url);
			surfaces.forEach(resetGlass);
			renderer.destroy();
		};
	}, [background, file, mobile]);
	function position(node: HTMLElement, x: number, y: number) {
		const root = stage.current!;
		node.style.left = Math.max(0, Math.min(x, root.clientWidth - node.offsetWidth)) + 'px';
		node.style.top = Math.max(0, Math.min(y, root.clientHeight - node.offsetHeight)) + 'px';
		invalidate.current();
	}
	function reset() {
		const node = stage.current!.querySelector<HTMLElement>('.glass-move')!;
		node.style.removeProperty('left');
		node.style.removeProperty('top');
		invalidate.current();
	}
	return (
		<>
			<div className="glass-preview-toolbar">
				<Segmented
					value={mobile ? 'phone' : 'desktop'}
					onChange={(v) => {
						setMobile(v === 'phone');
						reset();
					}}
					options={(['desktop', 'phone'] as const).map((value) => ({
						value,
						label: t(`glass.${value}`)
					}))}
				/>
				<Select<Background>
					aria-label={t('glass.background')}
					value={background}
					onChange={setBackground}
					options={[...backgrounds, ...(file ? ['file' as const] : [])].map((value) => ({
						value,
						label: t(`glass.${value}`)
					}))}
				/>
				<Button onClick={() => picker.current?.click()}>{t('glass.choose')}</Button>
				<input
					hidden
					type="file"
					ref={picker}
					accept="image/*,video/*"
					onChange={(e) => {
						const f = e.target.files?.[0];
						if (f) {
							setFile(f);
							setBackground('file');
						}
						e.target.value = '';
					}}
				/>
				{(background === 'mosaic' ||
					(background === 'file' && file?.type.startsWith('video/'))) && (
					<Button onClick={() => setPaused(!paused)}>
						{t(paused ? 'glass.play' : 'glass.pause')}
					</Button>
				)}
			</div>
			{failed && <div role="alert">{t('glass.failed')}</div>}
			<div className="glass-stage" data-mobile={mobile} ref={stage}>
				<canvas aria-hidden="true" />
				<canvas hidden aria-hidden="true" />
				<div data-sample="live" className="glass-top">
					<b>Fuyao</b>
					<span>{t('glass.search')}</span>
				</div>
				{!mobile && (
					<div data-sample="panel" data-glass-variant="panel" className="glass-menu">
						{t('glass.home')}
						<br />
						{t('glass.posts')}
						<br />
						{t('glass.albums')}
					</div>
				)}
				<div data-sample="card" data-glass-content="" className="glass-story">
					<strong>{t('glass.posts')}</strong>
					<span data-glass-secondary="">{t('glass.story')}</span>
				</div>
				<button
					type="button"
					className="glass-move"
					data-sample="card"
					data-glass-content=""
					aria-label={t('glass.move')}
					onDoubleClick={reset}
					onPointerDown={(e) => {
						const n = e.currentTarget;
						n.setPointerCapture(e.pointerId);
						drag.current = { x: e.clientX - n.offsetLeft, y: e.clientY - n.offsetTop };
					}}
					onLostPointerCapture={() => {
						drag.current = null;
						invalidate.current();
					}}
					onPointerMove={(e) => {
						if (drag.current)
							position(e.currentTarget, e.clientX - drag.current.x, e.clientY - drag.current.y);
					}}
					onKeyDown={(e) => {
						const n = e.currentTarget;
						if (e.key === 'Home') reset();
						else if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
							position(
								n,
								n.offsetLeft + (e.key === 'ArrowLeft' ? -8 : e.key === 'ArrowRight' ? 8 : 0),
								n.offsetTop + (e.key === 'ArrowUp' ? -8 : e.key === 'ArrowDown' ? 8 : 0)
							);
						} else return;
						e.preventDefault();
					}}
				>
					<strong>{t('glass.profile')}</strong>
					<span data-glass-secondary="">{t('glass.move')}</span>
				</button>
				<div className="glass-bottom" data-sample="live">
					{t('glass.home')} · {t('glass.posts')} · {t('glass.albums')}
				</div>
			</div>
			<div className="glass-switch">
				<small>{t(`glass.backend.${backend}`)}</small>
				<Button size="small" type="text" onClick={reset}>
					{t('glass.recenter')}
				</Button>
			</div>
		</>
	);
}
