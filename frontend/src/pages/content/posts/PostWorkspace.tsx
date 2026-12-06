import { useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePageHeader } from '../../../components/PageHeader';
import { queryChoice } from '../../../lib/navigation/query';
import { selectionDuration, type SelectionInput } from '../../../lib/ui/selectionMotion';
import { useReducedMotion } from '../../../lib/ui/useReducedMotion';
import PostsPage from './PostsPage';
import PostVocabularyPage from './PostVocabularyPage';
import PostMediaPage from './PostMediaPage';
import PostWorkspaceTabs, { PostWorkspaceHeaderContext, postWorkspaceSections } from './PostWorkspaceTabs';

export default function PostWorkspace() {
	const [params] = useSearchParams();
	const section = queryChoice(params, 'tab', postWorkspaceSections, 'posts');
	const pageRef = useRef<HTMLDivElement>(null);
	const previous = useRef(section);
	const activation = useRef<{ section: string; input: SelectionInput | undefined }>(undefined);
	const reducedMotion = useReducedMotion();
	const tabs = <PostWorkspaceTabs current={section} onSectionInput={(section, input) => {
		activation.current = { section, input };
	}} />;
	const headerActive = usePageHeader({ leading: tabs });

	useLayoutEffect(() => {
		const lastSection = previous.current;
		previous.current = section;
		const page = pageRef.current;
		if (lastSection === section || typeof page?.animate !== 'function') return;
		const forward = postWorkspaceSections.indexOf(section) > postWorkspaceSections.indexOf(lastSection);
		const input = activation.current?.section === section ? activation.current.input : undefined;
		activation.current = undefined;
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
