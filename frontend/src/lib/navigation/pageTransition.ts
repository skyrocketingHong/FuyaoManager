/**
 * Page change transitions (robot-platform's useWorkspaceNavigation `commit`
 * and the view-transition rules in libraries/ui/styles/stage.css): a
 * a navigation between pages cross-fades the desktop workspace. The sidebar
 * and top bar stay live while their route-specific contents update.
 *
 * react-router runs the transition for a navigation that passes
 * `viewTransition`, and repeats it for the matching back/forward trips. This
 * wrapper sets that option once for the whole console instead of at every
 * navigate call and link. It stays out of the way when the navigation replaces
 * the history entry, changes only the query string or hash, explicitly sets
 * the option, or when a workspace snapshot could cover navigation controls.
 */
import { useCallback, useContext } from 'react';
import { createBrowserRouter, resolvePath, UNSAFE_ViewTransitionContext, type To } from 'react-router-dom';

type Router = ReturnType<typeof createBrowserRouter>;
type NavigateOptions = NonNullable<Parameters<Router['navigate']>[1]>;
/** `router.navigate` without its overloads: a number steps through history, null means the current location. */
type Navigate = (to: To | number | null, options?: NavigateOptions) => Promise<void>;

/** Whether `to` leaves the current page: another pathname, not another tab or filter. */
export function isPageChange(to: To, pathname: string): boolean {
	return resolvePath(to, pathname).pathname.replace(/\/+$/, '') !== pathname.replace(/\/+$/, '');
}

/** Whether the browser can animate page changes right now. */
export function pageTransitionSupported(allowNarrow = false): boolean {
	return (
		typeof document !== 'undefined' &&
		typeof document.startViewTransition === 'function' &&
		typeof window !== 'undefined' &&
		typeof window.matchMedia === 'function' &&
		!window.matchMedia(allowNarrow
			? '(prefers-reduced-motion: reduce)'
			: '(max-width: 991px), (prefers-reduced-motion: reduce)').matches &&
		!document.querySelector('.app-sider[data-peeking]')
	);
}

/** Selects both ends of one route pair and stays inert in a declarative Router. */
export function usePairedPageTransition(firstPath: string, secondPath: string): boolean {
	const transition = useContext(UNSAFE_ViewTransitionContext);
	if (!transition.isTransitioning) return false;
	const current = transition.currentLocation.pathname;
	const next = transition.nextLocation.pathname;
	return (current === firstPath && next === secondPath) || (current === secondPath && next === firstPath);
}

export function usePageTransitionOrigin(targetPath: string): string | undefined {
	const transition = useContext(UNSAFE_ViewTransitionContext);
	if (transition.isTransitioning && transition.nextLocation.pathname === targetPath)
		return transition.currentLocation.pathname;
}

export function isVisiblePageTransitionTarget(element: HTMLElement): boolean {
	const bounds = element.getBoundingClientRect();
	const viewport = element.closest('.shell-content, .topbar-main, .sidebar-panel')?.getBoundingClientRect();
	return bounds.width > 0 && bounds.height > 0 &&
		(!viewport || (bounds.right > viewport.left && bounds.left < viewport.right &&
			bounds.bottom > viewport.top && bounds.top < viewport.bottom));
}

export function useSharedPageTitle(firstPath: string, secondPath: string, enabled = true) {
	const active = usePairedPageTransition(firstPath, secondPath) && enabled;
	return useCallback((element: HTMLElement | null) => {
		if (!active || !element || !isVisiblePageTransitionTarget(element)) return;
		element.style.viewTransitionName = 'route-shared-title';
		return () => { element.style.removeProperty('view-transition-name'); };
	}, [active]);
}

export function withPageTransitions(router: Router): Router {
	const navigate = router.navigate as Navigate;
	router.navigate = ((to: To | number | null, options?: NavigateOptions) => {
		const choice = options && 'viewTransition' in options ? options.viewTransition : undefined;
		if (to === null || typeof to === 'number' || options?.replace || choice !== undefined)
			return navigate(to, options);
		if (pageTransitionSupported() && isPageChange(to, router.state.location.pathname))
			return navigate(to, { ...options, viewTransition: true } as NavigateOptions);
		return navigate(to, options);
	}) as Router['navigate'];
	return router;
}
