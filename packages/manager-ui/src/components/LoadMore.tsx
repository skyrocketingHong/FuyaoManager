import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { useUiDefaults } from "./hostDefaults";
import { SkeletonBody } from "./loadingSkeleton";
import { Button } from "antd";
import "../styles/load-more.css";

export type LoadMoreControls = {
  active: boolean;
  loading: boolean;
  onLoad: () => void;
};

export type LoadMoreLabels = {
  loading?: string;
  loadMore?: string;
  allLoaded?: (count: number) => string;
};

export const LoadMoreLabelsContext = createContext<LoadMoreLabels>({});

type LoadMoreProps = LoadMoreControls & {
  rows: readonly object[] | undefined;
  labels?: LoadMoreLabels;
};

/** Batched list footer: button, loading indicator and final count share a 40px row and never auto-load. */
export function LoadMore({ active, loading, onLoad, rows, labels }: LoadMoreProps) {
  const contextLabels = useContext(LoadMoreLabelsContext);
  const defaults = useUiDefaults();
  const mergedLabels = { ...defaults.labels, ...contextLabels, ...labels };
  const footer = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (loading || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (document.activeElement === document.body) (button.current ?? footer.current)?.focus({ preventScroll: true });
  }, [active, loading, rows?.length]);

  if (!rows?.length) return null;
  return (
    <div className="table-load-more" role="status" aria-live="polite" ref={footer} tabIndex={-1}>
      {loading ? (
        <>
          <SkeletonBody skeleton="tag" />
          <span className="sr-only">{mergedLabels.loading ?? "正在加载"}</span>
        </>
      ) : active ? (
        <Button size="small" ref={button} onClick={(event) => {
          restoreFocus.current = document.activeElement === event.currentTarget;
          onLoad();
        }}>
          {mergedLabels.loadMore ?? "继续加载"}
        </Button>
      ) : (
        <span className="table-load-more-count">
          {(mergedLabels.allLoaded ?? ((count: number) => `共 ${count} 条，已全部加载`))(rows.length)}
        </span>
      )}
    </div>
  );
}
