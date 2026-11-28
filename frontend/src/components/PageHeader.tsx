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
import { Segmented } from 'antd';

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
	disabled,
	ariaLabel
}: {
	value: string;
	options: { label: ReactNode; value: string; disabled?: boolean }[];
	onChange: (value: string) => void;
	disabled?: boolean;
	ariaLabel: string;
}) {
	const segmented = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const node = segmented.current;
		const active = node?.querySelector('.view-switch-label[data-active]');
		if (!node || !active) return;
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
		const observer = new ResizeObserver(reveal);
		observer.observe(active);
		observer.observe(node);
		if (toolbar) observer.observe(toolbar);
		reveal();
		return () => observer.disconnect();
	}, [value]);

	return (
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
			onChange={(next) => onChange(String(next))}
		/>
	);
}
