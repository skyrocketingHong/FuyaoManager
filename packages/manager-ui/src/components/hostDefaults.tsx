import { createContext, useContext, type ReactNode } from "react";
import type { ReorderMessages } from "../motion/useReorder";

export interface UiReorderLabels {
  instructions?: string;
  handle?: (args: { name: string; position: number; total: number }) => string;
  moveToPosition?: (position: number) => string;
}

export interface UiDefaults {
  labels?: {
    loading?: string;
    loadMore?: string;
    allLoaded?: (count: number) => string;
    refresh?: string;
    retry?: string;
    buildDetails?: string;
    versionDetails?: (version: string) => string;
    aiFailed?: string;
    reorder?: UiReorderLabels;
    reorderMessages?: Partial<ReorderMessages>;
  };
  icons?: { refresh?: ReactNode; grip?: ReactNode; sparkles?: ReactNode };
  inlineDialogTitleSpace?: boolean;
  dataTableRowMotion?: boolean;
  dataTableTextWrap?: boolean;
  formatAiError?: (error: unknown) => string;
}

const defaultUiDefaults: UiDefaults = {};
const UiDefaultsContext = createContext<UiDefaults>(defaultUiDefaults);
let fallbackFactory: (() => UiDefaults) | undefined;

/** Registers host-level defaults used whenever no UiDefaultsProvider wraps a subtree. */
export function setUiDefaultsFallback(factory: (() => UiDefaults) | undefined) {
  fallbackFactory = factory;
}

export function UiDefaultsProvider({ value, children }: { value: UiDefaults; children: ReactNode }) {
  return <UiDefaultsContext.Provider value={value}>{children}</UiDefaultsContext.Provider>;
}

export function useUiDefaults(): UiDefaults {
  const ctx = useContext(UiDefaultsContext);
  const fb = fallbackFactory?.() ?? defaultUiDefaults;
  return {
    ...fb,
    ...ctx,
    labels: {
      ...fb.labels,
      ...ctx.labels,
      reorder: { ...fb.labels?.reorder, ...ctx.labels?.reorder },
      reorderMessages: { ...fb.labels?.reorderMessages, ...ctx.labels?.reorderMessages },
    },
    icons: { ...fb.icons, ...ctx.icons },
  };
}
