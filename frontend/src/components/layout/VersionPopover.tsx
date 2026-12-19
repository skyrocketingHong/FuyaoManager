// Version details reuse the same retained surface for toolbar and table capsules.
import { Button, Popover, type ButtonProps } from 'antd';
import './version-popover.css';
import {
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
	type KeyboardEvent,
	type ReactNode
} from 'react';
import { type SurfaceInput } from '../../lib/ui/anchorMotion';
import { pillMotionDuration, animatePillBounds, rebasePillBounds, samePillBounds, type PillBounds } from '../../lib/ui/pillMotion';

function reducedMotion() {
	return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function hasPopupLayout(rect: DOMRect) {
	return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0;
}

function timingFor(input: SurfaceInput, closing = false) {
	return pillMotionDuration(input === 'touch', input === 'keyboard', closing);
}

export default function VersionPopover({
	open,
	loading = false,
	onOpenChange,
	label,
	children,
	content,
	tableTitle,
	size = 'middle'
}: {
	open: boolean;
	loading?: boolean;
	onOpenChange: (open: boolean) => void;
	label: string;
	children: ReactNode;
	content: ReactNode;
	tableTitle?: string;
	size?: ButtonProps['size'];
}) {
	const id = useId();
	const table = tableTitle !== undefined;
	const input = useRef<SurfaceInput>('mouse');
	const initialSurfaceOpacity = useRef(0);
	const initialOpacity = useRef<string | undefined>(undefined);
	const animatedPopup = useRef<HTMLElement | undefined>(undefined);
	const trigger = useRef<HTMLButtonElement>(null);
	const [panel, setPanel] = useState<HTMLElement | null>(null);
	const surface = panel?.closest<HTMLElement>(table ? '.table-version-popover-surface' : '.version-popover-surface');
	const popup = surface?.closest<HTMLElement>('.ant-popover');
	const initial = useRef<PillBounds>(undefined);
	const morph = useRef<Animation>(undefined);
	const fade = useRef<Animation>(undefined);
	const [closing, setClosing] = useState(false);

	const animateSurface = useCallback((
		node: HTMLElement, from: PillBounds | undefined, layout: PillBounds, opacity: number, closing = false
	) => {
		if (reducedMotion()) {
			try {
				return node.animate([{ opacity }, { opacity: closing ? 0 : 1 }], {
					duration: 120, easing: 'ease-out', fill: closing ? 'both' : 'backwards'
				});
			} catch {
				return;
			}
		}
		return animatePillBounds(node, from, trigger.current?.getBoundingClientRect(), layout, closing, timingFor(input.current, closing), opacity);
	}, []);

	const cancel = useCallback(() => {
		morph.current?.cancel();
		fade.current?.cancel();
		morph.current = fade.current = undefined;
		animatedPopup.current?.removeAttribute('data-version-morphing');
		animatedPopup.current = undefined;
	}, []);

	// Reduced motion switched on mid-morph ends the morph where it is.
	useEffect(() => {
		const preference =
			typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
		const onPreference = () => {
			if (preference?.matches) {
				cancel();
				setClosing(false);
			}
		};
		const finish = () => morph.current?.finish?.();
		window.addEventListener('resize', finish);
		preference?.addEventListener?.('change', onPreference);
		return () => {
			window.removeEventListener('resize', finish);
			cancel();
			preference?.removeEventListener?.('change', onPreference);
		};
	}, [cancel]);

	useLayoutEffect(() => {
		if (!open || !panel || !surface || !popup) return;
		let previousLayout: PillBounds | undefined;
		// The portal can still be hidden when its ref attaches, and the details
		// can change size once they load. The placement box ignores the surface transform.
		const measure = () => {
			const layout = popup.getBoundingClientRect();
			if (!hasPopupLayout(layout)) return;
			const previous = previousLayout;
			if (previous && (!morph.current || samePillBounds(previous, layout))) return;
			previousLayout = layout;
			const from = previous
				? rebasePillBounds(surface.getBoundingClientRect(), previous, layout)
				: initial.current;
			const opacity = previous ? Number(getComputedStyle(surface).opacity || 1) : initialSurfaceOpacity.current;
			initialSurfaceOpacity.current = 0;
			initial.current = undefined;
			morph.current?.cancel();
			const animation = animateSurface(surface, from, layout, opacity);
			morph.current = animation;
			popup.toggleAttribute('data-version-morphing', !!animation);
			animatedPopup.current = animation ? popup : undefined;
			if (animation) {
				const finish = () => {
					if (morph.current !== animation) return;
					morph.current = undefined;
					popup.removeAttribute('data-version-morphing');
				};
				void animation.finished.then(finish, finish);
			}
			if (!previous) {
				panel.focus({ preventScroll: true });
				if (animation && !reducedMotion()) {
					const below = layout.top >= (trigger.current?.getBoundingClientRect().top ?? 0);
					fade.current = panel.firstElementChild?.animate([
						{ opacity: initialOpacity.current || 0, transform: below ? 'translateY(-4px)' : 'translateY(4px)' },
						{ opacity: 1, transform: 'translateY(0px)' }
					], { duration: timingFor(input.current), easing: 'ease-out', fill: 'backwards' });
					void fade.current?.finished.catch(() => {});
					initialOpacity.current = undefined;
				}
			}
		};
		measure();
		const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined;
		resizeObserver?.observe(popup);
		const placementObserver = new MutationObserver(measure);
		placementObserver.observe(popup, { attributes: true, attributeFilter: ['style'] });
		return () => {
			resizeObserver?.disconnect();
			placementObserver.disconnect();
		};
	}, [animateSurface, open, panel, popup, surface, table]);

	useLayoutEffect(() => {
		if (!open && !closing) cancel();
	}, [open, closing, cancel]);

	function changeOpen(next: boolean) {
		if (next === open) return;
		if (next) {
			initial.current = closing ? surface?.getBoundingClientRect() : undefined;
			initialSurfaceOpacity.current = closing && surface ? Number(getComputedStyle(surface).opacity || 1) : 0;
			initialOpacity.current = closing && panel?.firstElementChild ? getComputedStyle(panel.firstElementChild).opacity : undefined;
			cancel();
			setClosing(false);
		} else if (surface && popup) {
			const layout = popup.getBoundingClientRect();
			const from = surface.getBoundingClientRect();
			const surfaceOpacity = Number(getComputedStyle(surface).opacity || 1);
			const details = panel?.firstElementChild;
			const opacity = details && getComputedStyle(details).opacity;
			cancel();
			const animation = hasPopupLayout(layout)
				? animateSurface(surface, from, layout, surfaceOpacity, true)
				: undefined;
			if (animation) {
				morph.current = animation;
				popup.setAttribute('data-version-morphing', '');
				animatedPopup.current = popup;
				if (details && !reducedMotion()) {
					fade.current = details.animate([{ opacity: opacity || 1 }, { opacity: 0 }], {
						duration: timingFor(input.current, true) * 0.7, easing: 'ease-out', fill: 'both'
					});
					void fade.current.finished.catch(() => {});
				}
				setClosing(true);
				const finish = () => {
					if (morph.current !== animation) return;
					popup.removeAttribute('data-version-morphing');
					setClosing(false);
				};
				void animation.finished.then(finish, finish);
			}
		}
		onOpenChange(next);
	}

	function onEscapeKeyDown(event: KeyboardEvent<HTMLElement>) {
		if (open && event.key === 'Escape' && !event.defaultPrevented) {
			input.current = 'keyboard';
			event.stopPropagation();
			closeAndFocus();
		}
	}

	function closeAndFocus() {
		changeOpen(false);
		trigger.current?.focus({ preventScroll: true });
	}

	return (
		<>
		{!table && (open || closing) && (
			<div className="version-popover-backdrop" aria-hidden="true"
				onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }}
				onClick={event => { event.preventDefault(); event.stopPropagation(); closeAndFocus(); }} />
		)}
		<Popover
			open={open || closing}
			onOpenChange={changeOpen}
			trigger="click"
			placement={table ? 'top' : 'bottomRight'}
			title={tableTitle}
			fresh
			arrow={table}
			motion={{ motionName: '' }}
			classNames={table ? { root: 'table-version-popover', container: 'table-version-popover-surface' } : {
				root: 'version-popover', container: 'version-popover-surface'
			}}
			content={
				<section
					ref={setPanel}
					role="dialog"
					tabIndex={-1}
					inert={!open}
					className={table ? undefined : 'version-popover-content'}
					id={id}
					aria-label={label}
					onKeyDown={onEscapeKeyDown}
				>
					<div>{content}</div>
				</section>
			}
		>
			<Button
				ref={trigger}
				type="text"
				size={size}
				className={table ? 'version-badge' : 'version-badge topbar-version'}
				data-state={table ? undefined : open ? (loading ? 'loading' : 'expanded') : 'compact'}
				title={table ? undefined : label}
				aria-label={label}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-controls={open ? id : undefined}
				onClick={() => {
					if (closing) changeOpen(true);
				}}
				onPointerDownCapture={(event) => { input.current = event.pointerType === 'mouse' ? 'mouse' : 'touch'; }}
				onKeyDown={(event) => {
					if (event.key === 'Enter' || event.key === ' ') input.current = 'keyboard';
					onEscapeKeyDown(event);
				}}
			>
				{children}
			</Button>
		</Popover>
		</>
	);
}
