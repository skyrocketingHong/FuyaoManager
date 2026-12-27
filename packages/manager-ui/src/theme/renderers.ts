import type { GlobalToken, ThemeConfig } from "antd";
import type { PlatformThemeVariables } from "./appearance";
import { skinDefinition, type PlatformSkin } from "./skins";
import { techControls } from "./skins/navy-tech/controls";
import { chartMarks, techSeries, techChart, techChartEnter, techFill } from "./skins/navy-tech/chart";
import { trackEdges } from "./skins/navy-tech/edges";

type Renderer = {
  controls?: (variables: PlatformThemeVariables) => ThemeConfig;
  trackEdges?: (root: HTMLElement) => void | (() => void);
  chart?: {
    series: (primary: string) => string[];
    theme: (token: GlobalToken) => ReturnType<typeof techChart>;
    enter: Record<"line" | "column" | "area", { type: string; duration: number; easing: string }>;
    fill: typeof techFill;
    marks: typeof chartMarks;
  };
};

const renderers: Record<PlatformSkin, Renderer> = {
  standard: {},
  "navy-tech": {
    controls: techControls, trackEdges,
    chart: { series: techSeries, theme: techChart, enter: techChartEnter, fill: techFill, marks: chartMarks },
  },
};

export function skinRenderer(id: unknown) {
  return renderers[skinDefinition(id).id];
}
