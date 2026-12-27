import { glassChart, glassControls } from "./skins/liquid-glass/controls";
import { GlassBackdrop, GlassRail, mountGlass } from "./skins/liquid-glass/surfaces";
import type { ComponentType } from "react";
import { ThemeRail } from "./skins/navy-tech/ThemeRail";
import { TechnologyBackdrop } from "./skins/navy-tech/TechnologyBackdrop";
import type { GlobalToken, ThemeConfig } from "antd";
import type { PlatformThemeVariables } from "./appearance";
import { skinDefinition, type PlatformSkin } from "./skins";
import { techControls } from "./skins/navy-tech/controls";
import { chartMarks, techSeries, techChart, techChartEnter, techFill } from "./skins/navy-tech/chart";
import { trackEdges } from "./skins/navy-tech/edges";

type Renderer = {
  controls?: (variables: PlatformThemeVariables, mode: "light" | "dark") => ThemeConfig;
  presentation?: { Rail: ComponentType; Backdrop: ComponentType };
  mount?: (root: HTMLElement) => void | (() => void);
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
  "liquid-glass": {
    controls: glassControls, mount: mountGlass, chart: glassChart,
    presentation: { Rail: GlassRail, Backdrop: GlassBackdrop },
  },
  "navy-tech": {
    controls: techControls, trackEdges,
    presentation: { Rail: ThemeRail, Backdrop: TechnologyBackdrop },
    chart: { series: techSeries, theme: techChart, enter: techChartEnter, fill: techFill, marks: chartMarks },
  },
};

export function skinRenderer(id: unknown) {
  return renderers[skinDefinition(id).id];
}
