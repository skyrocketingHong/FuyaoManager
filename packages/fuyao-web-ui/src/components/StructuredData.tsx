import { useState, type ReactNode } from "react";
import { Descriptions, Empty, Pagination } from "antd";
import { DriverTable, type DriverTableColumn } from "./DriverTable";

type Props = { value: unknown; labels?: Record<string, string>; emptyText?: string };
type DataRow = { index: number; value: unknown };

const commonLabels: Record<string, string> = {
  code: "状态码", message: "消息", msg: "消息", error: "错误", status: "状态", type: "类型",
  name: "名称", id: "编号", timestamp: "时间戳", time: "时间", version: "版本", count: "数量",
  value: "读数", unit: "单位", result: "结果", data: "数据", items: "项目", enabled: "已启用",
};
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isScalar = (value: unknown) => value === null || typeof value !== "object";

function scalar(value: unknown): ReactNode {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "是" : "否";
  return <span className={typeof value === "number" ? "version-text structured-data-value" : "structured-data-value"}>
    {String(value)}
  </span>;
}

function StructuredArray({ value, labels, emptyText }: { value: unknown[]; labels: Record<string, string>; emptyText: string }) {
  const [page, setPage] = useState(1), [pageSize, setPageSize] = useState(10);
  const label = (key: string) => Object.hasOwn(labels, key) ? labels[key]
    : Object.hasOwn(commonLabels, key) ? commonLabels[key] : key;
  if (!value.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />;
  const records = value.every(isObject);
  const keys = records ? [...new Set(value.flatMap((row) => Object.keys(row)))] : [];
  const columns: DriverTableColumn<DataRow>[] = [{ title: "序号", key: "index", width: 64, render: (_, row) => row.index + 1 },
    ...(keys.length ? keys.map((key) => ({ title: label(key), key,
      render: (_: unknown, row: DataRow) => {
        const record = row.value as Record<string, unknown>;
        const cell = Object.hasOwn(record, key) ? record[key] : undefined;
        return isScalar(cell) ? scalar(cell) : <StructuredData value={cell} labels={labels} emptyText={emptyText} />;
      } })) : [{ title: "内容", key: "value", render: (_: unknown, row: DataRow) =>
        isScalar(row.value) ? scalar(row.value) : <StructuredData value={row.value} labels={labels} emptyText={emptyText} /> }]),
  ];
  const current = Math.min(page, Math.ceil(value.length / pageSize));
  const rows = value.map((item, index) => ({ index, value: item })).slice((current - 1) * pageSize, current * pageSize);
  return <>
    <DriverTable<DataRow> className="structured-data-table" label="结构化数据" empty={emptyText} rowKey={(row) => row.index}
      columns={columns} rows={rows} minWidth={64 + (columns.length - 1) * 180} />
    {value.length > 10 && <div className="structured-data-pagination"><Pagination size="small" current={current} pageSize={pageSize}
      total={value.length} showSizeChanger pageSizeOptions={[10, 20, 50]} onChange={(next, size) => { setPage(next); setPageSize(size); }} /></div>}
  </>;
}

/** 保留完整字段与列表；分页只控制呈现，不截断设备返回值。 */
export function StructuredData({ value, labels = {}, emptyText = "暂无数据" }: Props) {
  const label = (key: string) => Object.hasOwn(labels, key) ? labels[key]
    : Object.hasOwn(commonLabels, key) ? commonLabels[key] : key;
  if (isScalar(value)) return scalar(value);
  if (Array.isArray(value)) return <StructuredArray value={value} labels={labels} emptyText={emptyText} />;
  const entries = Object.entries(value as Record<string, unknown>);
  if (!entries.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />;
  const fields = entries.filter(([, item]) => isScalar(item));
  const groups = entries.filter(([, item]) => !isScalar(item));
  return <div className="structured-data">
    {!!fields.length && <Descriptions size="small" column={1} items={fields.map(([key, item]) => ({
      key, label: label(key), children: scalar(item),
    }))} />}
    {groups.map(([key, item]) => <section key={key} className="structured-data-group" aria-label={label(key)}>
      <div className="structured-data-heading">{label(key)}</div>
      <StructuredData value={item} labels={labels} emptyText={emptyText} />
    </section>)}
  </div>;
}
