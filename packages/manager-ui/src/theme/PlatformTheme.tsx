import { observeEntrances } from "../motion/entrances";
import { useEffect, useLayoutEffect, useMemo, useRef, useCallback, type CSSProperties, type ReactNode, type HTMLAttributes } from "react";
import { ConfigProvider, type ConfigProviderProps } from "antd";
import { useSelectHints } from "../components/selectHints";
import { observeOverflowText } from "../components/textOverflow";
import "../styles/overflow-text.css";
import zhCN from "antd/locale/zh_CN";
import { type PlatformThemeMode, type PlatformThemeVariables } from "./appearance";

import { controlTheme, mountThemeMaterial, selectConfig } from "./controlTheme";
export { selectConfig } from "./controlTheme";

import { skinDefinition } from "./skins";
import { readGlass } from "./appearance";
import { useReducedMotion } from "../motion/useReducedMotion";
import { skinRenderer } from "./renderers";

type ThemeProps = {
  mode: PlatformThemeMode;
  variables: PlatformThemeVariables;
  cssVar?: boolean;
  scrollOverflowText?: boolean;
  locale?: ConfigProviderProps["locale"];
  modal?: ConfigProviderProps["modal"];
  reducedMotion?: boolean;
  extraVariables?: Record<string, string>;
  children: ReactNode;
};

function useSkin({ mode, variables, cssVar = false, reducedMotion }: Pick<ThemeProps, "mode" | "variables" | "cssVar" | "reducedMotion">, local = false) {
  const ref = useRef<HTMLDivElement>(null);
  const skin = skinDefinition(variables["--ui-skin"]);
  const intensity = skin.effects ? variables["--ui-effects"] ?? "standard" : undefined;
  const scheme = skin.fixedMode ?? mode;
  const systemReduced = useReducedMotion();
  const reduce = !!reducedMotion || intensity === "static" ||
    !!(skin.glass && (systemReduced || readGlass(variables).reading.reduced));
  const config = useMemo(() => ({
    ...controlTheme(scheme, variables, cssVar, reduce),
    inherit: !local,
  }), [scheme, variables, cssVar, reduce, local]);
  useEffect(() => {
    const root = local ? ref.current : document.documentElement;
    if (!root) return;
    const renderer = skinRenderer(skin.id);
    if (renderer.mount) return mountThemeMaterial(root, skin.id);
    if (!reduce && intensity !== "light") return renderer.trackEdges?.(root);
  }, [skin.id, reduce, intensity, local]);
  return { ref, scheme, reduce, intensity, skin: skin.id, config };
}

/** A local palette never publishes preferences or mutates the document root. */
export function SkinScope({ children, className, mode, variables, reducedMotion, cssVar, ...props }:
  Pick<ThemeProps, "mode" | "variables" | "reducedMotion" | "cssVar" | "children"> & Omit<HTMLAttributes<HTMLDivElement>, "style">) {
  const { ref, scheme, reduce, intensity, skin, config } = useSkin({ mode, variables, reducedMotion, cssVar }, true);
  const container = useCallback((trigger?: HTMLElement) =>
    trigger?.closest<HTMLElement>("[data-ui-skin]") ?? ref.current ?? document.body, []);
  return <div {...props} ref={ref} className={["ui-skin-scope", scheme, className].filter(Boolean).join(" ")}
    data-ui-skin={skin} data-ui-effects={intensity} data-ui-reduced-motion={reduce ? "" : undefined}
    style={{ ...variables, colorScheme: scheme } as CSSProperties}>
    <ConfigProvider theme={config} select={selectConfig} getPopupContainer={container}>{children}{useSelectHints(ref)}</ConfigProvider>
  </div>;
}

export function PlatformTheme(props: ThemeProps) {
  const { variables, scrollOverflowText, locale = zhCN, modal, extraVariables, children } = props;
  const { scheme, reduce, intensity, skin, config } = useSkin(props);
  useEffect(() => observeOverflowText(document.body, !scrollOverflowText), [scrollOverflowText]);
  useLayoutEffect(observeEntrances, []);
  const owned = useRef(new Set<string>());
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", scheme === "dark");
    root.style.colorScheme = scheme;
    if (root.dataset.uiSkin !== skin) root.dataset.uiSkin = skin;
    root.toggleAttribute("data-ui-reduced-motion", reduce);
    if (intensity) root.dataset.uiEffects = intensity;
    else delete root.dataset.uiEffects;
    const next = { ...variables, ...extraVariables };
    for (const name of owned.current) if (!Object.hasOwn(next, name)) root.style.removeProperty(name);
    owned.current = new Set(Object.keys(next));
    for (const [name, value] of Object.entries(next)) {
      if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
    }
  }, [scheme, skin, variables, extraVariables, reduce, intensity]);
  return <ConfigProvider select={selectConfig} locale={locale} theme={config} modal={modal}>{children}{useSelectHints()}</ConfigProvider>;
}
