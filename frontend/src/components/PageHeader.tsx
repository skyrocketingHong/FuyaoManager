/**
 * PageHeader: the top-bar slot mechanism. Pages publish their filters,
 * search, stats, tabs, and primary actions into the shell's top bar instead
 * of rendering duplicate local toolbars. Registrations are scoped — the
 * scope string carries the account generation, the route, and the site id,
 * so switching pages, sites, or accounts invalidates stale entries even if
 * a cleanup runs late. Unmounting removes the entry via the layout-effect
 * cleanup.
 */
import {
	createContext,
	useCallback,
	useContext,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode
} from 'react';
import { Segmented, theme } from 'antd';
import { samePillBounds, type PillBounds } from '../lib/ui/pillMotion';
import { animateSelection, type SelectionInput } from '../lib/ui/selectionMotion';
import { useReducedMotion } from '../lib/ui/useReducedMotion';

export interface PageHeaderContent {
	leading?: ReactNode;
	content?: ReactNode;
	actions?: ReactNode;
}

interface Registration {
	scope: string;
	publish: (owner: string, scope: string, value: PageHeaderContent) => () => void;
}

const RegistrationContext = createContext<Registration | null>(null);
const ContentContext = createContext<PageHeaderContent | undefined>(undefined);

export function PageHeaderProvider({ scope, children }: { scope: string; children: ReactNode }) {
	const [records, setRecords] = useState(
		() => new Map<string, { scope: string; value: PageHeaderContent }>()
	);

	const publish = useCallback((owner: string, expectedScope: string, value: PageHeaderContent) => {
		const record = { scope: expectedScope, value };
		setRecords((current) => new Map(current).set(owner, record));
		return () => {
			setRecords((current) => {
				if (current.get(owner) !== record) return current;
				const next = new Map(current);
				next.delete(owner);
				return next;
			});
		};
	}, []);

	const registration = useMemo(() => ({ scope, publish }), [scope, publish]);
	const value = useMemo(() => {
		const slots: PageHeaderContent = {};
		for (const record of records.values()) {
			if (record.scope !== scope) continue;
			const { leading, content, actions } = record.value;
			if (leading !== undefined) slots.leading = leading;
			if (content !== undefined) slots.content = content;
			if (actions !== undefined) slots.actions = actions;
		}
		return slots;
	}, [records, scope]);

	return (
		<RegistrationContext.Provider value={registration}>
			<ContentContext.Provider value={value}>{children}</ContentContext.Provider>
		</RegistrationContext.Provider>
	);
}

/**
 * Publishes top-bar content for the calling page. Returns false when no
 * provider is mounted so the page can fall back to rendering locally.
 */
export function usePageHeader(value: PageHeaderContent, enabled = true): boolean {
	const registration = useContext(RegistrationContext);
	const owner = useId();
	const { leading, content, actions } = value;
	useLayoutEffect(() => {
		if (!enabled || !registration) return undefined;
		return registration.publish(owner, registration.scope, { leading, content, actions });
	}, [registration, owner, enabled, leading, content, actions]);
	return !!registration;
}

export function usePageHeaderContent(): PageHeaderContent | undefined {
	return useContext(ContentContext);
}

export function ViewSwitchLabel({ active, children }: { active: boolean; children: ReactNode }) {
	return (
		<span
			className="view-switch-label"
			data-label={typeof children === 'string' ? children : undefined}
			data-active={active ? '' : undefined}
		>
			<span>{children}</span>
		</span>
	);
}

/** In-page switches render as top-bar segmented tabs, never a second tab bar. */
export function PageTabs({
	value,
	options,
	onChange,
	onSelectionInput,
	disabled,
	ariaLabel
}: {
	value: string;
	options: { label: ReactNode; value: string; disabled?: boolean }[];
	onChange: (value: string) => void;
	onSelectionInput?: (value: string, input: SelectionInput | undefined) => void;
	disabled?: boolean;
	ariaLabel: string;
}) {
	const segmented = useRef<HTMLDivElement>(null);
	const selection = useRef<HTMLSpanElement>(null);
	const track = useRef<HTMLDivElement>(null);
	const animation = useRef<Animation>(undefined);
	const last = useRef<{ value: string; bounds: PillBounds }>(undefined);
	const input = useRef<SelectionInput>(undefined);
	const reducedMotion = useReducedMotion();
	const { token } = theme.useToken();
	useLayoutEffect(() => () => animation.current?.cancel(), []);

	useLayoutEffect(() => {
		const node = segmented.current;
		const active = node?.querySelector('.view-switch-label[data-active]');
		const marker = selection.current;
		const surface = track.current;
		const selected = active?.closest('.view-switch-item');
		const hideSelection = () => {
			if (surface) delete surface.dataset.selectionReady;
			animation.current?.cancel();
			last.current = undefined;
		};
		if (!node || !active) {
			hideSelection();
			return;
		}
		const toolbar = node.closest('.topbar-main');
		const reveal = () => {
			for (const viewport of [node, toolbar]) {
				if (!viewport || viewport.scrollWidth <= viewport.clientWidth) continue;
				const target = active.getBoundingClientRect();
				const bounds = viewport.getBoundingClientRect();
				if (target.left < bounds.left + 8) viewport.scrollLeft += target.left - bounds.left - 8;
				else if (target.right > bounds.right - 8) viewport.scrollLeft += target.right - bounds.right + 8;
			}
		};
		const position = () => {
			reveal();
			if (typeof marker?.animate !== 'function' || !surface || !selected) return;
			const bounds = selected.getBoundingClientRect();
			if (bounds.width <= 0 || bounds.height <= 0) {
				hideSelection();
				return;
			}
			const trackBounds = surface.getBoundingClientRect();
			const target = {
				left: bounds.left - trackBounds.left,
				top: bounds.top - trackBounds.top,
				width: bounds.width,
				height: bounds.height
			};
			const previous = last.current;
			if (previous?.value === value && samePillBounds(previous.bounds, target)) return;

			const current = marker.getBoundingClientRect();
			animation.current?.cancel();
			last.current = { value, bounds: target };
			marker.style.left = `${target.left}px`;
			marker.style.top = `${target.top}px`;
			marker.style.width = `${target.width}px`;
			marker.style.height = `${target.height}px`;
			surface.dataset.selectionReady = '';

			const modality = input.current ?? (matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse');
			input.current = undefined;
			if (previous && previous.value !== value && current.width > 0 && current.height > 0 &&
				!samePillBounds(current, bounds)) {
				animation.current = animateSelection(marker, current, bounds, modality, reducedMotion);
			}
		};
		const observer = new ResizeObserver(position);
		observer.observe(active);
		observer.observe(node);
		if (toolbar) observer.observe(toolbar);
		position();
		return () => observer.disconnect();
	}, [value, reducedMotion]);
	useLayoutEffect(() => {
		if (reducedMotion) animation.current?.cancel();
	}, [reducedMotion]);

	const control = (
		<Segmented
			ref={segmented}
			className="topbar-tabs"
			classNames={{ item: 'view-switch-item' }}
			aria-label={ariaLabel}
			value={value}
			options={options.map((option) => ({
				...option,
				label: <ViewSwitchLabel active={option.value === value}>{option.label}</ViewSwitchLabel>
			}))}
			disabled={disabled}
			onChange={(next) => {
				const selectedValue = String(next);
				onSelectionInput?.(selectedValue, input.current);
				onChange(selectedValue);
			}}
		/>
	);
	return (
		<div
			className="page-tabs-selection"
			ref={track}
			onPointerDownCapture={(event) => { input.current = event.pointerType === 'mouse' ? 'mouse' : 'touch'; }}
			onKeyDownCapture={() => { input.current = 'keyboard'; }}
		>
			{control}
			<span
				className="page-tabs-indicator"
				aria-hidden="true"
				ref={selection}
				style={{ borderRadius: token.borderRadiusSM, boxShadow: token.boxShadowTertiary }}
			/>
		</div>
	);
}
