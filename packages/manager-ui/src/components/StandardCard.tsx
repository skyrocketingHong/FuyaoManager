import { useId, type ReactNode, type Ref } from "react";
import { Card, ConfigProvider, type CardProps } from "antd";
import { TableText } from "./TableText";
import { CardLoading, type LoadingSkeleton } from "./LoadingState";
import "../styles/card.css";

export type StandardCardHeaderProps = {
  title?: ReactNode;
  actions?: ReactNode;
  tags?: ReactNode;
  version?: string;
};

export function StandardCardHeader({ title, actions, tags, version, titleId }: StandardCardHeaderProps & {
  titleId?: string;
}) {
  if (!title && !actions && !tags && !version) return null;
  return <header className="standard-card-heading" role="presentation" data-has-title={!!title || undefined}>
    <span className="standard-card-glass" aria-hidden="true"><span /><span /><span /></span>
    <div className="standard-card-header">
      <div className="standard-card-leading">
        {title && <div className="standard-card-title" id={titleId} role="heading" aria-level={2}>
          {typeof title === "string" ? <TableText kind="title">{title}</TableText> : title}
        </div>}
        {actions && <ConfigProvider componentSize="small">
          <div className="standard-card-actions">{actions}</div>
        </ConfigProvider>}
      </div>
      {(tags || version) && <div className="standard-card-meta">
        {tags && <div className="standard-card-tags">{tags}</div>}
        {version && <span className="standard-card-version" title={`版本 ${version}`}>{version}</span>}
      </div>}
    </div>
  </header>;
}

type StandardCardProps = Omit<CardProps, "title" | "extra" | "actions" | "loading"> & StandardCardHeaderProps & {
  ref?: Ref<HTMLDivElement>;
  footerActions?: CardProps["actions"];
  flush?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  loadingSkeleton?: LoadingSkeleton;
};

export function StandardCard({ title, actions, tags, version, children, className, footerActions, flush, loading, loadingLabel, loadingSkeleton = "facts", ref, ...props }: StandardCardProps) {
  const titleId = useId();
  return <Card {...props} ref={ref} className={["standard-card", loading && "standard-card--loading", className].filter(Boolean).join(" ")}
    classNames={context => {
      const slots = typeof props.classNames === "function" ? props.classNames(context) : props.classNames;
      return { ...slots, body: ["panel-card-body", slots?.body].filter(Boolean).join(" ") };
    }}
    actions={footerActions} aria-labelledby={props["aria-labelledby"] ?? (title && !props["aria-label"] ? titleId : undefined)}>
    <StandardCardHeader title={title} actions={actions} tags={tags} version={version} titleId={titleId} />
    {loading ? <CardLoading label={loadingLabel} skeleton={loadingSkeleton} /> :
      flush ? children : <div className="standard-card-content">{children}</div>}
  </Card>;
}
