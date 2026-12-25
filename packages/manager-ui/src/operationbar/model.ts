import type { OperationBarItem } from "./OperationBarItems";

export type PageVersionSource = {
  kind: "driver" | "platform-module" | "workbench-module";
  id: string;
  title: string;
  route?: string;
  builtin?: boolean;
};

export type PageHeaderContent = {
  version?: string;
  versionSource?: PageVersionSource;
  controlsPaused?: boolean;
  activityKey?: string;
  connectionDeviceId?: string;
  title?: string;
  breadcrumbs?: { title: string; path?: string }[];
  content?: OperationBarItem[];
  actions?: OperationBarItem[];
  driverControls?: OperationBarItem[];
};
export type PageHeaderRecord = { scope: string; value: PageHeaderContent };

export function mergePageHeaderRecords(records: Iterable<[string, PageHeaderRecord]>, scope: string): PageHeaderContent {
  const selected = [...records].filter(([, record]) => record.scope === scope);
  const value = selected.reduce<PageHeaderContent>((result, [, record]) => {
    const { driverControls: _controls, ...page } = record.value;
    return { ...result, ...page };
  }, {});
  value.driverControls = selected.flatMap(([owner, record]) =>
    (record.value.driverControls ?? []).map((item) => ({ ...item, key: `${owner}:${item.key}` })));
  return value;
}
