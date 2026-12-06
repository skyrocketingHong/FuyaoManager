import { createContext, useContext, type ReactNode, type Ref } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageTabs, usePageHeader, type PageHeaderContent } from '../../../components/PageHeader';
import { t } from '../../../lib/i18n/index';
import { tabDestination } from '../../../lib/navigation/query';
import type { SelectionInput } from '../../../lib/ui/selectionMotion';

export const postWorkspaceSections = ['posts', 'categories', 'tags', 'media'] as const;
export type PostWorkspaceSection = (typeof postWorkspaceSections)[number];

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

export default function PostWorkspaceTabs({ current, onSectionInput }: {
	current: PostWorkspaceSection;
	onSectionInput?: (section: string, input: SelectionInput | undefined) => void;
}) {
	const { siteId } = useParams<{ siteId: string }>();
	const navigate = useNavigate();
	const base = postWorkspacePath(siteId);
	return (
		<PageTabs
			value={current}
			ariaLabel={t('posts.workspace')}
			continuousSelection
			onSelectionInput={onSectionInput}
			options={[
				{ value: 'posts', label: t('posts.articles') },
				{ value: 'categories', label: t('taxonomy.categories') },
				{ value: 'tags', label: t('taxonomy.tags') },
				{ value: 'media', label: t('posts.media') }
			]}
			onChange={(value) => {
				navigate(value === 'posts' ? base : tabDestination(base, '', value));
			}}
		/>
	);
}
