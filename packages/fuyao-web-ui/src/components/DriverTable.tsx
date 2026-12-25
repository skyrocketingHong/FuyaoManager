import type { Key, ReactNode } from "react";
import { Spin } from "antd";
import { tableCellText } from "./TableText";
import "../styles/driver-table.css";

export type DriverTableColumn<Row> = {
  key: string;
  title: ReactNode;
  width?: number | string;
  render: (value: unknown, row: Row, index: number) => ReactNode;
};

export function DriverTable<Row>({ rows, columns, rowKey, label, empty, loading = false, minWidth, className = "" }: {
  rows: readonly Row[];
  columns: DriverTableColumn<Row>[];
  rowKey: (row: Row, index: number) => Key;
  label: string;
  empty: ReactNode;
  loading?: boolean;
  minWidth?: number | string;
  className?: string;
}) {
  return <Spin spinning={loading}>
    <div className={`driver-table ${className}`.trim()} role="region" aria-label={label} tabIndex={0}>
      <table style={{ minWidth }}>
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col" style={{ width: column.width }}>{tableCellText(column.title)}</th>)}</tr></thead>
        <tbody>{rows.length ? rows.map((row, index) => <tr key={rowKey(row, index)}>
          {columns.map((column) => <td key={column.key}>{tableCellText(column.render(undefined, row, index))}</td>)}
        </tr>) : <tr><td colSpan={columns.length} className="driver-table-empty">{empty}</td></tr>}</tbody>
      </table>
    </div>
  </Spin>;
}
