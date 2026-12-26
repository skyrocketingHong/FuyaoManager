import { useState, type Key, type ReactNode } from "react";
import { Spin } from "antd";
import { tableCellText } from "./TableText";
import { indexedSorter } from "./tableSort";
import "../styles/driver-table.css";

export type DriverTableColumn<Row> = {
  key: string;
  title: ReactNode;
  width?: number | string;
  dataIndex?: keyof Row & (string | number);
  sorter?: false | ((left: Row, right: Row) => number);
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
  // Driver pages have a strict HTML size budget. Use semantic cells and the shared column rules.
  const [sort, setSort] = useState<{ key: string; direction: "ascending" | "descending" }>();
  const headers = columns.map(({ key, title, width, dataIndex, sorter }) => ({
    key, title, width, compare: sorter ?? (dataIndex === undefined ? undefined : indexedSorter(dataIndex)),
  }));
  const compare = sort && headers.find(column => column.key === sort.key)?.compare;
  const records = rows.map((row, index) => ({ row, index }));
  if (sort && compare) {
    const order = sort.direction === "ascending" ? 1 : -1;
    records.sort((a, b) => order * compare(a.row, b.row));
  }
  return <Spin spinning={loading}>
    <div className={`driver-table data-table ${className}`.trim()} role="region" aria-label={label} tabIndex={0}>
      <table aria-label={label} style={{ minWidth }}>
        <thead><tr>{headers.map(({ key, title, width, compare }) => {
          const direction = compare && sort?.key === key ? sort.direction : undefined;
          const next = direction === "ascending" ? "descending" : direction === "descending" ? undefined : "ascending";
          return <th key={key} scope="col" style={{ width }} aria-sort={direction} data-sortable={compare ? "" : undefined}>
            {compare ? <button type="button" onClick={() => setSort(next && { key, direction: next })}>
              {tableCellText(title)}<span className="driver-table-sorter" aria-hidden="true" />
            </button> : tableCellText(title)}
          </th>;
        })}</tr></thead>
        <tbody>{records.length ? records.map(({ row, index }) => <tr key={rowKey(row, index)}>
          {columns.map(column => <td key={column.key}>{tableCellText(
            column.render(column.dataIndex === undefined ? undefined : row[column.dataIndex], row, index),
          )}</td>)}
        </tr>) : <tr><td colSpan={columns.length} className="driver-table-empty">{empty}</td></tr>}</tbody>
      </table>
    </div>
  </Spin>;
}
