import "../styles/loading.css";

export type LoadingShape = "text" | "short" | "tag" | "field" | "avatar" | "rail" | "circle" | "dashboard" | "media";
export type LoadingSkeleton = LoadingShape | "facts" | "form" | "table" | "cards" | readonly (readonly LoadingShape[])[];
export type SkeletonProps = {
  /** Rows describe the layout known before the request, never the returned data. */
  skeleton?: LoadingSkeleton;
  columns?: number;
  motion?: "shimmer" | "pulse" | "wave" | "still";
};

export function SkeletonBody({ skeleton, columns = 3, motion = "shimmer" }: SkeletonProps & { skeleton: LoadingSkeleton }) {
  const layout = typeof skeleton === "string" ? skeleton : "rows";
  const count = Number.isSafeInteger(columns) && columns > 0 && columns <= 128 ? columns : 3;
  const rows: readonly (readonly LoadingShape[])[] = typeof skeleton !== "string" ? skeleton
    : skeleton === "table" ? Array.from({ length: 2 }, () => Array<LoadingShape>(count).fill("text"))
    : skeleton === "facts" ? [["short", "tag"], ["text"], ["short"]]
    : skeleton === "form" ? [["short"], ["field"], ["short"], ["field"]]
    : skeleton === "cards" ? [["avatar", "text"], ["avatar", "text"], ["avatar", "text"]]
    : [[skeleton]];
  return <span className="loading-skeleton" data-layout={layout} data-motion={motion} aria-hidden="true">
    {rows.map((row, i) => <span className="loading-skeleton-row" key={i}>
      {row.map((shape, j) => <span className="loading-shape" key={j} data-shape={shape} />)}
    </span>)}
  </span>;
}
