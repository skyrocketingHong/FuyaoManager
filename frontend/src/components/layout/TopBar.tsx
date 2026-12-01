// Adapted from robot-platform/frontend/components/platform/operationbar/TopBar.tsx.
import type { ReactNode } from 'react';
import { ConfigProvider } from 'antd';
import PlatformVersion from './PlatformVersion';
import { ProgressiveBlur } from './ProgressiveBlur';
import { usePageHeaderContent } from '../PageHeader';
import { t } from '../../lib/i18n/index';
import { useToolbarScroll } from './useToolbarScroll';

export default function TopBar({ navigationSlot, scopeSlot, compactNavigation, decorationSlot, pageName }: {
	navigationSlot?: ReactNode;
	scopeSlot?: ReactNode;
	compactNavigation?: boolean;
	decorationSlot?: ReactNode;
	pageName?: string;
}) {
	const header = usePageHeaderContent();
	const toolbar = useToolbarScroll();
	const pageControlsOverflow = toolbar.left || toolbar.right;
	const navigation = <div className="topbar-navigation">{navigationSlot}{scopeSlot}</div>;

	return (
		<ConfigProvider componentSize="middle">
			<header className="topbar shell-header">
				<ProgressiveBlur edge="top" />
				{!compactNavigation && navigation}
				{/* The page area in one row that scrolls sideways; the fades
				    follow the edges that still hide content. */}
				<div
					className="topbar-scroll"
					data-fade-left={toolbar.left ? '' : undefined}
					data-fade-right={toolbar.right ? '' : undefined}
				>
					<div
						className="topbar-main"
						ref={toolbar.scroll}
						role={pageControlsOverflow ? 'region' : undefined}
						aria-label={pageControlsOverflow ? t('app.pageControls') : undefined}
						tabIndex={pageControlsOverflow ? 0 : undefined}
					>
						<div className="topbar-items" ref={toolbar.content}>
							{compactNavigation && navigation}
							{header?.leading && <div className="topbar-page-leading">{header.leading}</div>}
							{header?.content && <div className="topbar-page-content">{header.content}</div>}
							{header?.actions && <div className="topbar-page-actions">{header.actions}</div>}
						</div>
					</div>
				</div>
				<div className="topbar-session">
					{decorationSlot}
					<PlatformVersion pageName={pageName} />
				</div>
			</header>
		</ConfigProvider>
	);
}
