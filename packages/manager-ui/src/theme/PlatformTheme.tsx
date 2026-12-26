import { observeEntrances } from "../motion/entrances";
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { ConfigProvider, type ConfigProviderProps } from "antd";
import { useSelectHints } from "../components/selectHints";
import { observeOverflowText } from "../components/textOverflow";
import "../styles/overflow-text.css";
import zhCN from "antd/locale/zh_CN";
import { type PlatformThemeMode, type PlatformThemeVariables } from "./appearance";

import { controlTheme, selectConfig } from "./controlTheme";
export { selectConfig } from "./controlTheme";

export function PlatformTheme({ mode, variables, cssVar = false, scrollOverflowText = false, locale = zhCN, modal, reducedMotion = false, extraVariables, children }: {
  mode: PlatformThemeMode;
  variables: PlatformThemeVariables;
  cssVar?: boolean;
  scrollOverflowText?: boolean;
  locale?: ConfigProviderProps["locale"];
  modal?: ConfigProviderProps["modal"];
  reducedMotion?: boolean;
  extraVariables?: Record<string, string>;
  children: ReactNode;
}) {
  useEffect(() => observeOverflowText(document.body, !scrollOverflowText), [scrollOverflowText]);
  const config = useMemo(() => { const base = controlTheme(mode, variables, cssVar); return reducedMotion ? { ...base, token: { ...base.token, motion: false } } : base; }, [mode, variables, cssVar, reducedMotion]);
  useLayoutEffect(observeEntrances, []);
  const owned = useRef(new Set<string>());
  useLayoutEffect(() => {
    const root = document.documentElement;
    const skin = variables["--ui-skin"] === "navy-tech" ? "navy-tech" : "standard";
    const scheme = skin === "navy-tech" ? "dark" : mode;
    root.classList.toggle("dark", scheme === "dark");
    root.style.colorScheme = scheme;
    if (root.dataset.uiSkin !== skin) root.dataset.uiSkin = skin;
    root.toggleAttribute("data-ui-reduced-motion", reducedMotion);
    const next = { ...variables, ...extraVariables };
    for (const name of owned.current) if (!Object.hasOwn(next, name)) root.style.removeProperty(name);
    owned.current = new Set(Object.keys(next));
    for (const [name, value] of Object.entries(next)) {
      if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
    }
  }, [mode, variables, extraVariables, reducedMotion]);
  return <ConfigProvider select={selectConfig} locale={locale} theme={config} modal={modal}>{children}{useSelectHints()}</ConfigProvider>;
}
