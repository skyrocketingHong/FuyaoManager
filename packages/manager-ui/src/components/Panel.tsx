import { useCallback, useId, useLayoutEffect, useRef, type ReactNode, type Ref, type RefObject } from "react";
import clsx from "clsx";
import { Card } from "antd";
import { StandardCard, StandardCardHeader, type StandardCardHeaderProps } from "./StandardCard";
import { LoadingState } from "./LoadingState";
import { useUiDefaults } from "./hostDefaults";
import { cardRows } from "../layout/workspaceLayout";
import "../styles/panel.css";
import "../styles/overlay-panel.css";
import { ChevronDown, ChevronUp } from "lucide-react";
import { ActionButton } from "./ActionButton";

export type CardVariant = "info" | "telemetry" | "media" | "map" | "control" | "table" | "form";
function panelSkeleton(variant?: CardVariant) {
  switch (variant) {
    case "media":
    case "map": return "media";
    case "table": return "table";
    case "form":
    case "control": return "form";
    default: return "facts";
  }
}

export type PanelLayout = "standard" | "classic" | "overlay";

type PanelProps = StandardCardHeaderProps & {
  variant?: CardVariant;
  disclosure?: { open: boolean; toggle: () => void; label: string };
  label?: string;
  className?: string;
  loading?: boolean;
  children: ReactNode;
  /** classic renders the plain bordered card/table-panel anatomy without glass blur. */
  layout?: PanelLayout;
  /** Classic body without extra body wrapper when true; defaults to classic non-flush body. */
  flush?: boolean;
  loadingLabel?: string;
  role?: string;
};

/** Publishes the classic list heading's height so the column header pins flush below it. */
function usePanelHeadingBlock(frame: RefObject<HTMLDivElement | null>, hasHeading: boolean) {
  useLayoutEffect(() => {
    const content = frame.current;
    if (!content || !hasHeading) return;
    const heading = content.querySelector<HTMLElement>(":scope > .panel-heading");
    if (!heading) return;
    const measure = () => content.style.setProperty("--panel-heading-block", `${heading.offsetHeight}px`);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(heading);
    return () => {
      observer.disconnect();
      content.style.removeProperty("--panel-heading-block");
    };
  }, [frame, hasHeading]);
}

function ClassicHeading({ title, titleId, tags, actions }: { title?: ReactNode; titleId: string; tags?: ReactNode; actions?: ReactNode }) {
  if (!title && !tags && !actions) return null;
  return (
    <div className="panel-heading">
      {title && <h2 id={titleId}>{title}</h2>}
      {tags && <span className="tag-group">{tags}</span>}
      {actions && <div className="panel-actions control-group">{actions}</div>}
    </div>
  );
}

function mergeRefs<T>(...refs: Array<Ref<T> | undefined>) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    }
  };
}

function ClassicPanel({ variant, title, tags, actions, flush = false, loading, loadingLabel, className, children }: PanelProps) {
  const titleId = useId();
  const body = loading
    ? <LoadingState skeleton={panelSkeleton(variant)} variant="section" label={loadingLabel ?? "正在加载"} className="page-loading page-loading--section" />
    : children;
  return (
    <Card
      className={clsx("panel", flush && "panel--flush", className)}
      classNames={{ header: "panel-card-head", title: "panel-card-title", body: "panel-card-body" }}
      title={title || tags || actions ? <ClassicHeading title={title} titleId={titleId} tags={tags} actions={actions} /> : undefined}
      role={title ? "region" : undefined}
      aria-labelledby={title ? titleId : undefined}
      variant="outlined"
    >
      {flush ? body : <div className="panel-body">{body}</div>}
    </Card>
  );
}

/** Content height rounded up to grid rows unless snapRows is false. */
function usePanelRows<T extends HTMLElement>(hasHeading: boolean, snapRows = true) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card || typeof ResizeObserver === "undefined") return;
    const body = card.querySelector<HTMLElement>(":scope > .panel-card-body, :scope > .table-panel-content");
    if (!body) return;
    if (!hasHeading) {
      body.style.removeProperty("--panel-heading-block");
      return;
    }
    const head = body.querySelector<HTMLElement>(":scope > .standard-card-heading");
    const measure = () => {
      const styles = getComputedStyle(card);
      const unit = parseFloat(styles.getPropertyValue("--workspace-unit")) || 84;
      const gap = parseFloat(styles.getPropertyValue("--grid-gap")) || 12;
      if (snapRows) {
        const height = body.getBoundingClientRect().top - card.getBoundingClientRect().top + body.scrollHeight +
          (parseFloat(styles.borderBottomWidth) || 0);
        card.style.setProperty("--panel-rows", String(cardRows(height, unit, gap)));
      }
      card.style.setProperty("--standard-card-header-block", `${head?.offsetHeight ?? 0}px`);
      if (head) body.style.setProperty("--panel-heading-block", `${head.offsetHeight}px`);
      else body.style.removeProperty("--panel-heading-block");
    };
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    if (head) observer.observe(head);
    measure();
    return () => observer.disconnect();
  }, [hasHeading, snapRows]);
  return ref;
}

function OverlayPanel({ title, tags, actions, children, className, disclosure, loading, loadingLabel, variant, label }: PanelProps) {
  const titleId = useId(), bodyId = useId();
  const open = disclosure?.open ?? true;
  return <section className={clsx("ui-overlay", className)} data-card-template={variant}
    aria-label={label} aria-labelledby={!label && title ? titleId : undefined} data-open={open}>
    <header className="ui-overlay-heading">
      {title && <strong id={titleId} title={typeof title === "string" ? title : undefined}>{title}</strong>}
      {tags}{actions}
      {disclosure && <ActionButton size="small" type="text" aria-label={disclosure.label} aria-controls={bodyId}
        aria-expanded={open} icon={open ? <ChevronUp size={16} /> : <ChevronDown size={16} />} onClick={disclosure.toggle} />}
    </header>
    <div className="ui-overlay-content" id={bodyId} hidden={!open}>
      {open && (loading ? <LoadingState skeleton={panelSkeleton(variant)} variant="section" label={loadingLabel} /> : children)}
    </div>
  </section>;
}

export function Panel(props: PanelProps) {
  const defaults = useUiDefaults();
  const { disclosure, label, variant = "info", className, children, loading, loadingLabel, layout = "standard", flush, role, ...heading } = props;
  const ref = usePanelRows<HTMLDivElement>(!!(heading.title || heading.actions || heading.tags || heading.version), layout === "standard");
  if (layout === "overlay") return <OverlayPanel {...props} />;
  if (layout === "classic") return <ClassicPanel {...props} loadingLabel={loadingLabel ?? defaults.labels?.loading} />;
  const flushBody = flush ?? true;
  return (
    <StandardCard ref={ref} className={clsx("panel", `panel--${variant}`, className)}
      data-card-template={variant} flush={flushBody} loading={loading} loadingSkeleton={panelSkeleton(variant)} loadingLabel={loadingLabel ?? defaults.labels?.loading} role={role ?? (heading.title ? "region" : undefined)} {...heading}>
      {children}
    </StandardCard>
  );
}

type TablePanelProps = Omit<PanelProps, "variant" | "loading" | "flush" | "label" | "layout" | "disclosure"> & {
  layout?: Exclude<PanelLayout, "overlay">;
  tools?: ReactNode;
  scrollLabel?: string;
  contentRef?: Ref<HTMLDivElement>;
};

function ClassicTablePanel({ title, tags, actions, className, contentRef, children }: TablePanelProps) {
  const titleId = useId();
  const frame = useRef<HTMLDivElement>(null);
  usePanelHeadingBlock(frame, Boolean(title || tags || actions));
  const setFrame = useMemoMerge(frame, contentRef);
  return (
    <section
      className={clsx("panel", "panel--table", "table-panel", className)}
      data-card-template="table"
      aria-labelledby={title ? titleId : undefined}
    >
      <div className="table-panel-content" ref={setFrame}>
        <ClassicHeading title={title} titleId={titleId} tags={tags} actions={actions} />
        {children}
      </div>
    </section>
  );
}

function useMemoMerge<T extends HTMLElement>(local: RefObject<T | null>, external?: Ref<T>) {
  return useCallback((node: T | null) => {
    local.current = node;
    mergeRefs<T>(external)(node);
  }, [local, external]);
}

export function TablePanel(props: TablePanelProps) {
  const { title, tags, actions, tools, version, className, children, scrollLabel, layout = "standard" } = props;
  const hasHeading = layout === "standard" ? !!(title || tags || actions || tools || version) : false;
  const ref = usePanelRows<HTMLElement>(hasHeading);
  const titleId = useId();
  const localContent = useRef<HTMLDivElement>(null);
  const setContent = useMemoMerge(localContent, props.contentRef);
  if (layout === "classic") return <ClassicTablePanel {...props} />;
  return (
    <section ref={ref} className={clsx("panel", "panel--table", "table-panel", className)}
      data-card-template="table" aria-labelledby={title ? titleId : undefined}>
      <div className="table-panel-content" ref={setContent} role={scrollLabel ? "region" : undefined}
        aria-label={scrollLabel} tabIndex={scrollLabel ? 0 : undefined}>
        <StandardCardHeader title={title} titleId={titleId} tags={tags} actions={actions ?? tools} version={version} />
        {children}
      </div>
    </section>
  );
}
