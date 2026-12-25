"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { fitIdentifier } from "./textFit";
import type { Row } from "../core/domain/row";

export { Panel, TablePanel } from "./Panel";
export { StatusTag as Tag } from "./StatusTag";
export { DataTable } from "./DataTable";
export function TunnelMap({
  x = 0,
  y = 0,
  yaw = 0,
  points = [],
  selected = "",
  onPoint,
}: {
  x?: number | null;
  y?: number | null;
  yaw?: number | null;
  points?: Row[];
  selected?: string;
  onPoint?: (id: string) => void;
}) {
  const gridId = useId();
  const interactive = Boolean(onPoint);
  const svgRef = useRef<SVGSVGElement>(null);
  const [hitSize, setHitSize] = useState(64);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !interactive) return;
    const resize = new ResizeObserver(() => {
      const scale = svg.getScreenCTM()?.a;
      if (scale && scale > 0) setHitSize(Math.ceil(44 / scale));
    });
    resize.observe(svg);
    return () => resize.disconnect();
  }, [interactive]);
  const [labels, setLabels] = useState<string[]>([]);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const nodes = [...svg.querySelectorAll<SVGTextElement>("[data-point-label]")];
      if (!nodes.length) return;
      // Sweep labels in SVG coordinates. The nearest point on either side in each
      // overlapping line bounds the width, independent of display scaling.
      const positions = nodes.map((node, index) => ({ index, x: node.x.baseVal[0].value, y: node.y.baseVal[0].value }))
        .sort((a, b) => a.x - b.x);
      const widths = nodes.map(node => 2 * Math.min(node.x.baseVal[0].value, 860 - node.x.baseVal[0].value) - 8);
      for (const order of [positions, [...positions].reverse()]) {
        const nearest = new Map<number, number>();
        for (const { x, y, index } of order) {
          const line = Math.round(y);
          for (let row = line - 17; row <= line + 17; row++) {
            const neighbor = nearest.get(row);
            if (neighbor !== undefined) widths[index] = Math.min(widths[index], Math.abs(neighbor - x) - 8);
          }
          nearest.set(line, x);
        }
      }
      const style = getComputedStyle(nodes[0]);
      const next = nodes.map((_, index) =>
        fitIdentifier(String(points[index].name), widths[index], style) || String(index + 1));
      setLabels(previous => previous.length === next.length && previous.every((text, i) => text === next[i]) ? previous : next);
    };
    measure();
    document.fonts?.addEventListener("loadingdone", measure);
    return () => document.fonts?.removeEventListener("loadingdone", measure);
  }, [points, x, y]);
  const xs = [0, ...(x === null ? [] : [x]), ...points.map((p) => Number(p.x))],
    ys = [0, ...(y === null ? [] : [y]), ...points.map((p) => Number(p.y))];
  const xmin = Math.min(...xs) - 3,
    xmax = Math.max(...xs) + 5,
    ymin = Math.min(...ys) - 4,
    ymax = Math.max(...ys) + 4;
  const sx = (v: number) => 60 + ((v - xmin) / (xmax - xmin)) * 740,
    sy = (v: number) => 275 - ((v - ymin) / (ymax - ymin)) * 190;
  const path =
    "M " +
    sx(0) +
    " " +
    sy(0) +
    " " +
    points.map((p) => "L " + sx(Number(p.x)) + " " + sy(Number(p.y))).join(" ");
  return (
    <div className="map-surface">
      <svg
        ref={svgRef}
        className="route-map"
        viewBox="0 0 860 320"
        aria-label="路线配置与机器人位置"
      >
        <defs>
          <pattern id={gridId} width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M28 0H0V28" fill="none" className="route-grid" strokeWidth=".8" />
          </pattern>
        </defs>
        <rect width="860" height="320" fill={`url(#${gridId})`} />
        <path
          d={path}
          fill="none"
          className="route-line"
          opacity=".1"
          strokeWidth="14"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d={path} fill="none" className="route-line" strokeWidth="2" strokeDasharray="6 5" />
        {points.map((p, index) => (
          <g
            key={p.id}
            role={onPoint ? "button" : undefined}
            tabIndex={onPoint ? 0 : undefined}
            aria-label={onPoint ? "选择点位 " + p.name : undefined}
            aria-pressed={onPoint ? selected === p.id : undefined}
            onClick={() => onPoint?.(p.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onPoint?.(p.id);
              }
            }}
            style={{ cursor: onPoint ? "pointer" : "default" }}
          >
            <title>{p.name}</title>
            {onPoint && (
              <rect
                x={sx(Number(p.x)) - Math.max(120, hitSize) / 2}
                y={sy(Number(p.y)) + 12 - Math.max(80, hitSize) / 2}
                width={Math.max(120, hitSize)}
                height={Math.max(80, hitSize)}
                fill="transparent"
              />
            )}
            <circle
              cx={sx(Number(p.x))}
              cy={sy(Number(p.y))}
              r={selected === p.id ? 14 : 10}
              className={selected === p.id ? "route-point selected" : "route-point"}
              strokeWidth="2"
            />
            <text
              x={sx(Number(p.x))}
              y={sy(Number(p.y)) + 39}
              textAnchor="middle"
              data-point-label="" className="route-label"
              fontSize="15"
            >
              {labels[index] ?? p.name}
            </text>
          </g>
        ))}
        {x !== null && y !== null && yaw !== null && (
          <g
            transform={`translate(${sx(x)},${sy(y)}) rotate(${(-yaw * 180) / Math.PI})`}
            pointerEvents="none"
          >
            <circle r="22" className="route-home" fillOpacity=".12" />
            <circle r="12" className="route-home" />
            <path d="M-3 -5L6 0L-3 5Z" fill="var(--primary-foreground)" />
          </g>
        )}
        <text x={sx(0)} y={sy(0) - 50} textAnchor="middle" className="route-label" fontSize="15">
          起点
        </text>
      </svg>
      {points.some((point, i) => labels[i] && labels[i] !== point.name) && <details className="route-label-key">
        <summary>查看完整点位名称</summary>
        <ol>{points.map(point => <li key={point.id}>{point.name}</li>)}</ol>
      </details>}
    </div>
  );
}
export function timeText(value: string) {
  return value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "—";
}
export function downloadFile(name: string, content: string, mime = "application/json") {
  downloadBlob(name, new Blob([content], { type: mime }));
}
export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
