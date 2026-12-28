import type { ReactNode } from "react";
import type { TableColumnsType } from "antd";
import { DataTable } from "./DataTable";
import { VersionText } from "./VersionText";
import { useListExpansion } from "./useListExpansion";
import "../styles/control-groups.css";
import "../styles/log-table.css";
import "../styles/log-record.css";

export function LogDetails({ fields, original }: {
  fields: [string, string | number | undefined][];
  original?: string;
}) {
  return <dl className="log-record-detail ui-facts ui-pairs">
    {fields.filter(([, value]) => value !== undefined && value !== "").map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd><VersionText>{value}</VersionText></dd></div>)}
    {original && <div className="ui-full"><dt>记录原文</dt><dd className="log-record-original">{original}</dd></div>}
  </dl>;
}

export function LogTable<T extends object>({ entries, rowKey, columns, details, width, empty, manualSorting }: {
  entries: T[];
  rowKey: (entry: T) => string;
  columns: TableColumnsType<T>;
  details: (entry: T) => ReactNode;
  width: number;
  empty: ReactNode;
  manualSorting?: boolean;
}) {
  const expansion = useListExpansion(entries.map(rowKey));
  return <DataTable<T> className="operation-logs-table" rowKey={rowKey} dataSource={entries}
    columns={columns} manualSorting={manualSorting} pagination={false} scroll={{ x: width }}
    expandable={{ columnWidth: 48, expandedRowRender: details, showExpandAll: true,
      expandedRowKeys: expansion.expandedKeys, onExpandedRowsChange: expansion.onExpandedKeysChange }}
    locale={{ expand: "展开日志详情", collapse: "收起日志详情", emptyText: empty }} />;
}
