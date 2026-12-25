import type { ReactNode } from "react";
import { Panel, type CardVariant } from "../components/Panel";
import { ProgressiveBlur } from "./ProgressiveBlur";
import { VersionText } from "../components/VersionText";
import "../styles/workspace-widget-card.css";

export function WorkspaceWidgetCard({ title, version, headerActions, tags, variant, children }: {
  title?: string;
  version?: string;
  headerActions?: ReactNode;
  tags?: ReactNode;
  variant?: CardVariant;
  children: ReactNode;
}) {
  return <Panel variant={variant} className="workspace-widget-card"
    actions={headerActions || <></>} tags={tags}>
    {children}
    {(title || version) && <footer className="workspace-widget-footer" role="presentation">
      <ProgressiveBlur edge="bottom" className="workspace-widget-footer-blur" />
      {title && <div className="workspace-widget-title" role="heading" aria-level={2}>{title}</div>}
      {version && <VersionText className="workspace-widget-version" title={`版本 ${version}`}>{version}</VersionText>}
    </footer>}
  </Panel>;
}
