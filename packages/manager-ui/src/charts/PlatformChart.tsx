import { memo, useEffect, useMemo, useRef } from "react";
import { Area, Column, Line } from "@ant-design/plots";
import { theme } from "antd";
import { Temporal } from "../core/time/temporal";
import { skinRenderer } from "../theme/renderers";
import "./chart.css";

/** 时间轴接受带时区时间或 Unix 毫秒。点按展示顺序传入，null 和 segmentStart 可标记缺测。 */
export type ChartPoint = {
  at: string | number;
  value: number | null;
  raw?: string;
  segmentStart?: boolean;
};
export type ChartSeries = {
  id: string;
  title: string;
  unit?: string;
  color?: string;
  points: readonly ChartPoint[];
  /** 归一化时可传入外部统计范围，例如分桶前的极值。 */
  min?: number;
  max?: number;
};
export type ChartRange = { from: number; until: number };
export type PlatformChartProps = {
  series: readonly ChartSeries[];
  label: string;
  type?: "line" | "area" | "column";
  xAxis?: "time" | "number" | "category";
  range?: ChartRange;
  relative?: boolean;
  compact?: boolean;
  connectGaps?: boolean;
  formatValue?: (value: number) => string;
  onZoom?: (delta: number, position: number) => void;
  onReset?: () => void;
};

const formatNumber = new Intl.NumberFormat("zh-CN", { maximumSignificantDigits: 7 }).format;
const formatTimestamp = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hour12: false,
});
const text = (value: string) => value.replace(/[<>&]/g, "");

function coordinate(at: ChartPoint["at"], axis: PlatformChartProps["xAxis"]) {
  if (axis === "category") return String(at);
  if (axis === "number") return Number(at);
  if (typeof at === "number") return Math.abs(at) <= 8640000000000000 ? at : NaN;
  try { return Temporal.Instant.from(at).epochMilliseconds; } catch { return NaN; }
}

export function chartRows(series: readonly ChartSeries[], axis: PlatformChartProps["xAxis"], relative: boolean) {
  return series.flatMap(line => {
    let min = Infinity, max = -Infinity;
    if (relative) {
      for (const { value } of line.points) {
        if (value == null || !Number.isFinite(value)) continue;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      min = line.min ?? min;
      max = line.max ?? max;
    }
    let segment = 0;
    return line.points.flatMap(({ at, value, raw, segmentStart }) => {
      const time = coordinate(at, axis);
      if (value == null || !Number.isFinite(value) || (typeof time === "number" && !Number.isFinite(time))) {
        segment++;
        return [];
      }
      if (segmentStart) segment++;
      const level = !relative ? value : max === min ? 50 : (value - min) / (max - min) * 100;
      return [{ time, value, level, raw, curve: line.id, segment: line.id + "/" + segment,
        title: text(line.title), unit: text(line.unit ?? "") }];
    });
  });
}

export function chartSeriesColor(colors: readonly string[], index: number) {
  return colors[index] ?? `hsl(${Math.round(index * 137.508) % 360}, 68%, 55%)`;
}

export function useChartColors() {
  const { token } = theme.useToken();
  const chart = skinRenderer("managerSkin" in token ? token.managerSkin : undefined).chart;
  return useMemo(() => chart ? chart.series(token.colorPrimaryText) : [token.colorPrimary, token.colorSuccess, token.colorWarning, token.purple, token.colorError, token.cyan],
    [chart, token.colorPrimaryText, token.colorPrimary, token.colorSuccess, token.colorWarning, token.purple, token.colorError, token.cyan]);
}

/** 按光标在横轴上的比例缩放，范围、步长和边界由调用方提供。 */
export function zoomRange(range: ChartRange, delta: number, position: number,
  bounds: { minSpan: number; maxSpan: number; start?: number; end: number; step?: number }): ChartRange {
  const width = range.until - range.from;
  const factor = Math.exp(Math.max(-1, Math.min(1, delta / 360)));
  const step = bounds.step ?? 1;
  const span = Math.max(bounds.minSpan, Math.min(bounds.maxSpan, Math.round(width * factor / step) * step));
  if (span === width) return range;
  const until = Math.min(bounds.end, Math.max((bounds.start ?? -Infinity) + span,
    Math.round(range.until + (span - width) * (1 - position))));
  return { from: until - span, until };
}

const charts = { line: Line, area: Area, column: Column };
const transition = {
  enter: { type: "fadeIn", duration: 100, easing: "ease-out" },
  update: { type: "morphing", duration: 260, easing: "ease-out" },
  exit: { type: "fadeOut", duration: 80, easing: "ease-in" },
} as const;

export const PlatformChart = memo(function PlatformChart({
  series, label, type = "line", xAxis = "time", range, relative = false, compact = false,
  connectGaps = false, formatValue = formatNumber, onZoom, onReset,
}: PlatformChartProps) {
  const { token } = theme.useToken();
  const colors = useChartColors();
  const chart = skinRenderer("managerSkin" in token ? token.managerSkin : undefined).chart;
  const marks = chart?.marks(token);
  const chartTheme = useMemo(() => chart?.theme(token), [token, chart]);
  const seriesColors = useMemo(() => series.map((line, i) => line.color ?? chartSeriesColor(colors, i)), [series, colors]);
  const fill = useMemo(() => chart && type !== "line"
    ? chart.fill(new Map(series.map((line, i) => [line.id, seriesColors[i]])), type, token.colorBgContainer)
    : undefined, [chart, series, seriesColors, type, token.colorBgContainer]);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = container.current;
    if (!node || !onZoom) return;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
      onZoom(delta, Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width))));
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [onZoom]);

  const data = useMemo(() => chartRows(series, xAxis, relative), [series, xAxis, relative]);
  // 单独绘制缺测连线，避免生成额外散点、提示项或统计读数。
  const gaps = useMemo(() => {
    if (!connectGaps || type !== "line") return [];
    return data.flatMap((row, index) => {
      const previous = data[index - 1];
      if (!previous || row.curve !== previous.curve || row.segment === previous.segment) return [];
      return [previous, row].map(point => ({ time: point.time, level: point.level, gap: index }));
    });
  }, [connectGaps, data, type]);
  const longRange = range ? range.until - range.from >= 86400000 :
    data.length > 1 && Number(data[data.length - 1].time) - Number(data[0].time) >= 86400000;
  const axisTime = useMemo(() => new Intl.DateTimeFormat("zh-CN", {
    ...(longRange ? { month: "2-digit", day: "2-digit" } : { second: "2-digit" }),
    hour: "2-digit", minute: "2-digit", hour12: false,
  }), [longRange]);
  const Chart = charts[type];
  const motion = token.motion !== false && (token.motionBase !== 0 || token.motionUnit !== 0) &&
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: no-preference)").matches;
  const animation = chart ? { ...transition, enter: chart.enter[type] } : transition;
  const scaleLabel = relative ? "相对位置（%）" : series[0]?.unit;
  const categories = xAxis === "category";
  const ticks = useMemo(() => {
    if (!categories) return undefined;
    const values = [...new Set(data.map(point => point.time))];
    const count = compact ? 4 : 7;
    return values.length <= count ? values : Array.from({ length: count }, (_, i) =>
      values[Math.round(i * (values.length - 1) / (count - 1))]);
  }, [data, categories, compact]);
  return <div className="platform-chart" role="group" aria-label={label} tabIndex={onZoom ? 0 : undefined}
    onDoubleClick={onReset} onKeyDown={event => {
      if (event.ctrlKey || event.metaKey || !onZoom) return;
      if (event.key === "0") onReset?.();
      else if (["+", "=", "-"].includes(event.key)) onZoom(event.key === "-" ? 240 : -240, 0.5);
      else return;
      event.preventDefault();
    }}>
    {data.length ? <Chart theme={chartTheme} autoFit clip containerStyle={{ height: "100%", minWidth: 0 }}
      data={data} xField="time" yField="level" colorField="curve"
      {...(type === "column" ? { group: series.length > 1 } : { seriesField: "segment" })}
      scale={{ color: { domain: series.map(line => line.id), range: seriesColors },
        x: categories ? { type: "band", ticks } : { type: "linear", tickCount: compact ? 3 : 6, ...(range && { domain: [range.from, range.until], nice: false }) },
        y: relative ? { domain: [0, 100], nice: false } : { nice: true, zero: type !== "line", tickCount: compact ? 3 : 6 } }}
      {...(marks && type === "column" && { style: { fill, ...marks.column } })}
      {...(marks && type === "area" && { style: { fill, ...marks.area }, line: { style: { lineWidth: 2, ...marks.line } } })}
      {...(type === "line" && {
        style: { lineWidth: compact ? 1.8 : 2.4, lineJoin: "round", ...(marks && !compact && marks.line) },
        point: { size: data.length < 48 ? 2.8 : 1.1, style: marks && data.length < 48 ? marks.point : { lineWidth: 0 } },
      })}
      axis={{ x: { ...(xAxis === "time" && { labelFormatter: (v: number) => axisTime.format(Number(v)) }),
          labelFill: token.colorTextSecondary, labelAutoRotate: false, labelAutoHide: true },
        y: { title: compact ? false : scaleLabel, titleFill: token.colorTextSecondary, labelFill: token.colorTextSecondary,
          gridStroke: token.colorBorderSecondary, gridLineDash: [3, 4] } }}
      annotations={gaps.length ? [{ type: "line", data: gaps, encode: { x: "time", y: "level", series: "gap" },
        style: { stroke: token.colorTextSecondary, lineDash: [5, 4], lineWidth: 1.5 }, tooltip: false, animate: false }] : []}
      legend={false} animate={motion ? animation : false}
      tooltip={{ title: (d: typeof data[number]) => xAxis === "time" ? formatTimestamp.format(Number(d.time)) : text(String(d.time)),
        items: [(d: typeof data[number]) => ({ name: d.title, value: text(d.raw ?? formatValue(d.value)) + " " + d.unit })] }} /> :
      <p className="subtle" role="status">暂无有效数据。</p>}
  </div>;
}, (a, b) => {
  if (a.label !== b.label || a.type !== b.type || a.xAxis !== b.xAxis || a.relative !== b.relative ||
      a.compact !== b.compact || a.connectGaps !== b.connectGaps || a.formatValue !== b.formatValue ||
      a.onZoom !== b.onZoom || a.onReset !== b.onReset || a.range?.from !== b.range?.from || a.range?.until !== b.range?.until) return false;
  return a.series === b.series || a.series.length === b.series.length && a.series.every((s, i) => {
    const t = b.series[i];
    return s === t || s.id === t.id && s.title === t.title && s.unit === t.unit && s.color === t.color &&
      s.min === t.min && s.max === t.max && s.points.length === t.points.length &&
      s.points.every((p, j) => {
        const q = t.points[j];
        return p === q || p.at === q.at && p.value === q.value && p.raw === q.raw && p.segmentStart === q.segmentStart;
      });
  });
});
