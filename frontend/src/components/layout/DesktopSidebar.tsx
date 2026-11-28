// The desktop widths follow robot-platform's sidebarMode.ts (aa21ec10).
import { Layout } from 'antd';
import SidebarContent, { type SidebarContentProps } from './SidebarContent';
import { sidebarWidths, type VisibleSidebarMode } from './sidebarMode';

export default function DesktopSidebar({
	mode,
	...content
}: { mode: VisibleSidebarMode } & SidebarContentProps) {
	return (
		<Layout.Sider width={sidebarWidths[mode]} theme="light" className="app-sider" trigger={null} data-mode={mode}>
			<div className="sidebar-panel">
				<SidebarContent compact={mode === 'icons'} {...content} />
			</div>
		</Layout.Sider>
	);
}
