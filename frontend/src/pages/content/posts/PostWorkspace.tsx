import { useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePageHeader } from '../../../components/PageHeader';
import { queryChoice } from '../../../lib/navigation/query';
import { selectionDuration, type SelectionInput } from '../../../lib/ui/selectionMotion';
import { useReducedMotion } from '../../../lib/ui/useReducedMotion';
import PostsPage from './PostsPage';
import PostVocabularyPage from './PostVocabularyPage';
import PostMediaPage from './PostMediaPage';
import PostWorkspaceTabs, {
	PostWorkspaceHeaderContext,
	postWorkspaceSections,
	type NavigatePostSection,
	type PostWorkspaceSection
} from './PostWorkspaceTabs';
import './post-workspace-motion.css';

type ScopedWorkspace = HTMLElement & { startViewTransition?: Document['startViewTransition'] };
type ScopedNavigation = { section: PostWorkspaceSection; transition?: ViewTransition };

export default function PostWorkspace() {
	const [params] = useSearchParams();
	const section = queryChoice(params, 'tab', postWorkspaceSections, 'posts');
	const pageRef = useRef<HTMLDivElement>(null);
	const previous = useRef(section);
	const activation = useRef<{ section: string; input: SelectionInput | undefined }>(undefined);
	const scoped = useRef<ScopedNavigation | undefined>(undefined);
	const reducedMotion = useReducedMotion();
	const tabs = (
		<PostWorkspaceTabs
			current={section}
			onNavigate={navigateSection}
			onSectionInput={(section, input) => { activation.current = { section, input }; }}
		/>
	);
	const headerActive = usePageHeader({ leading: tabs });

	function navigateSection(next: PostWorkspaceSection, navigate: NavigatePostSection) {
		const workspace = pageRef.current?.closest<ScopedWorkspace>('#workspace');
		if (scoped.current || reducedMotion || typeof workspace?.startViewTransition !== 'function' ||
			!globalThis.CSS?.supports('selector(:active-view-transition-type(post-workspace-tab))')) {
			scoped.current?.transition?.skipTransition();
			scoped.current = undefined;
			void navigate();
			return;
		}

		const forward = postWorkspaceSections.indexOf(next) > postWorkspaceSections.indexOf(section);
		const input = activation.current?.input ?? (matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse');
		const request: ScopedNavigation = { section: next };
		scoped.current = request;
		const transition = workspace.startViewTransition({
			types: ['post-workspace-tab', forward ? 'post-tab-forward' : 'post-tab-backward', `post-tab-${input}`],
			update: async () => {
				if (scoped.current !== request) return;
				await navigate(true);
				if (previous.current !== next) {
					if (scoped.current === request) scoped.current = undefined;
					request.transition?.skipTransition();
				}
			}
		});
		request.transition = transition;
		const finish = () => {
			if (scoped.current === request) scoped.current = undefined;
		};
		void transition.ready.catch(() => {});
		void transition.updateCallbackDone.catch(() => {});
		void transition.finished.then(finish, finish);
	}

	useLayoutEffect(() => {
		const skip = () => scoped.current?.transition?.skipTransition();
		window.addEventListener('resize', skip);
		return () => {
			window.removeEventListener('resize', skip);
			skip();
			scoped.current = undefined;
		};
	}, []);

	useLayoutEffect(() => {
		if (reducedMotion) scoped.current?.transition?.skipTransition();
	}, [reducedMotion]);

	useLayoutEffect(() => {
		const lastSection = previous.current;
		previous.current = section;
		const page = pageRef.current;
		if (lastSection === section) return;
		const forward = postWorkspaceSections.indexOf(section) > postWorkspaceSections.indexOf(lastSection);
		const input = activation.current?.section === section ? activation.current.input : undefined;
		activation.current = undefined;
		if (scoped.current?.section === section || typeof page?.animate !== 'function') return;
		const modality = input ?? (matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse');
		const distance = (forward ? 1 : -1) * (modality === 'keyboard' ? 8 : 12);
		const animation = page.animate(
			reducedMotion
				? [{ opacity: 0 }, { opacity: 1 }]
				: [
					{ transform: `translateX(${distance}px)`, opacity: 0.55 },
					{ transform: 'translateX(0)', opacity: 1 }
				],
			{ duration: reducedMotion ? 150 : selectionDuration(modality), easing: 'ease-in-out' }
		);
		return () => animation.cancel();
	}, [section, reducedMotion]);

	return (
		<PostWorkspaceHeaderContext.Provider value={{ fallbackTabs: headerActive ? null : tabs, pageRef }}>
			{section === 'posts' && <PostsPage />}
			{(section === 'categories' || section === 'tags') && <PostVocabularyPage key={section} kind={section} />}
			{section === 'media' && <PostMediaPage />}
		</PostWorkspaceHeaderContext.Provider>
	);
}
