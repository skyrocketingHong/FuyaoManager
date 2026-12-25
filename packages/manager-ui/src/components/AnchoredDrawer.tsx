import { Drawer, type DrawerProps } from 'antd';
import { useRef, type MouseEvent } from 'react';
import type { SurfaceInput } from '../motion/anchorMotion';
import { useAnchoredDrawerMotion, type DrawerMotionOrigin } from '../motion/useAnchoredDrawerMotion';

export function drawerButtonOrigin(event: MouseEvent<HTMLElement>, useLabel = true): DrawerMotionOrigin {
	const element = event.currentTarget;
	const pointer = 'pointerType' in event.nativeEvent ? event.nativeEvent.pointerType : undefined;
	return {
		element,
		title: useLabel ? element.querySelector<HTMLElement>(':scope > span') ?? undefined : undefined,
		input: event.detail === 0 ? 'keyboard' : pointer && pointer !== 'mouse' ? 'touch' : 'mouse'
	};
}

export function AnchoredDrawer({
	open, origin, title, onClose, afterOpenChange, children, styles, ...props
}: DrawerProps & { origin?: DrawerMotionOrigin }) {
	const titleRef = useRef<HTMLSpanElement>(null);
	const closeInput = useRef<SurfaceInput | undefined>(undefined);
	const motion = useAnchoredDrawerMotion(origin, titleRef, closeInput);

	return (
		<Drawer
			{...props}
			open={open}
			title={<span ref={titleRef} tabIndex={-1}>{title}</span>}
			{...(motion ? { motion, autoFocus: false } : {})}
			styles={motion && !open && typeof styles !== 'function'
				? { ...styles, mask: { ...styles?.mask, pointerEvents: 'none' } }
				: styles}
			onClose={(event) => {
				const native = 'nativeEvent' in event ? event.nativeEvent : event;
				const pointer = 'pointerType' in native ? native.pointerType : undefined;
				closeInput.current = native instanceof KeyboardEvent || 'detail' in native && native.detail === 0
					? 'keyboard'
					: pointer && pointer !== 'mouse' ? 'touch' : undefined;
				onClose?.(event);
			}}
			afterOpenChange={(visible) => {
				afterOpenChange?.(visible);
				if (visible) return;
				queueMicrotask(() => {
					if (document.activeElement === document.body && origin?.element.isConnected) {
						origin.element.focus({ preventScroll: true });
					}
				});
			}}
		>
			{children}
		</Drawer>
	);
}

export { useAnchoredDrawerMotion } from '../motion/useAnchoredDrawerMotion';
export type { DrawerMotionOrigin } from '../motion/useAnchoredDrawerMotion';
