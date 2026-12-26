import { createContext, useContext, type ReactNode, type Ref } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageTabs, usePageHeader } from 'manager-ui/forms';
import type { PageHeaderContent } from 'manager-ui/forms';
import { t } from '../../../lib/i18n/index';
import { tabDestination } from '../../../lib/navigation/query';
import type { SelectionInput } from '../../../lib/ui/selectionMotion';

export const postWorkspaceSections = ['posts', 'categories', 'tags', 'media'] as const;
export type PostWorkspaceSection = (typeof postWorkspaceSections)[number];
export type NavigatePostSection = (synchronous?: boolean) => void | Promise<void>;

export const PostWorkspaceHeaderContext = createContext<{
	fallbackTabs: ReactNode;
	pageRef: Ref<HTMLDivElement>;
} | null>(null);

export function usePostWorkspaceHeader(current: PostWorkspaceSection, content: Omit<PageHeaderContent, 'leading'>) {
	const workspace = useContext(PostWorkspaceHeaderContext);
	const tabs = workspace ? workspace.fallbackTabs : <PostWorkspaceTabs current={current} />;
	const headerActive = usePageHeader({ ...content, leading: workspace ? undefined : tabs });
	return { headerActive, tabs, pageRef: workspace?.pageRef };
}

export function postWorkspacePath(siteId?: string): string {
	return siteId ? `/sites/${encodeURIComponent(siteId)}/posts` : '/content/posts';
}

export function LegacyPostSectionRedirect({ section }: { section: PostWorkspaceSection }) {
	const { siteId } = useParams<{ siteId: string }>();
	const { search, hash } = useLocation();
	return <Navigate to={{ ...tabDestination(postWorkspacePath(siteId), search, section), hash }} replace />;
}

export function LegacyPostVocabularyRedirect() {
	const [params] = useSearchParams();
	const section = params.get('view') === 'tags' ? 'tags' : 'categories';
	return <LegacyPostSectionRedirect section={section} />;
}

export default function PostWorkspaceTabs({ current, onSectionInput, onNavigate }: {
	current: PostWorkspaceSection;
	onSectionInput?: (section: string, input: SelectionInput | undefined) => void;
	onNavigate?: (section: PostWorkspaceSection, navigate: NavigatePostSection) => void;
}) {
	const { siteId } = useParams<{ siteId: string }>();
	const navigate = useNavigate();
	const base = postWorkspacePath(siteId);
	const [params] = useSearchParams();
	const origin = params.get('fromSite');
	const search = !siteId && origin ? '?fromSite=' + encodeURIComponent(origin) : '';
	return (
		<PageTabs
			value={current}
			ariaLabel={t('posts.workspace')}
			onSelectionInput={onSectionInput}
			options={[
				{ value: 'posts', label: t('posts.articles') },
				{ value: 'categories', label: t('taxonomy.categories') },
				{ value: 'tags', label: t('taxonomy.tags') },
				{ value: 'media', label: t('posts.media') }
			]}
			onChange={(value) => {
				const section = postWorkspaceSections.find((candidate) => candidate === value);
				if (!section) return;
				const to = section === 'posts' ? base + search : tabDestination(base, search, section);
				const update: NavigatePostSection = (synchronous) =>
					navigate(to, synchronous ? { flushSync: true, viewTransition: false } : undefined);
				if (onNavigate) onNavigate(section, update);
				else void update();
			}}
		/>
	);
}
