import type { TableProps, TableRef } from "antd";
import { Temporal } from "../core/time/temporal";
import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from "react";
import { TextTable } from "./TableText";
import { compareCellValues, sortableColumns } from "./tableSort";
import { LoadMore, type LoadMoreControls, type LoadMoreLabels } from "./LoadMore";
import { observeScrollEdges } from "../motion/scrollFade";
import { useTableRowMotion } from "../motion/useTableRowMotion";
import { useUiDefaults } from "./hostDefaults";

type LegacyTableProps = {
  heads: string[]; rows: ReactNode[][]; empty?: ReactNode;
  rowProps?: (index: number) => HTMLAttributes<HTMLTableRowElement>;
  columnWidths?: (number | string | undefined)[]; className?: string; minWidth?: number;
};
export type DataTableProps<Row extends object> = TableProps<Row> & {
  /** Disable automatic dataIndex sorting. Explicit sorters, including remote sorter: true, still apply. */
  manualSorting?: boolean;
  tableRef?: RefObject<TableRef | null>;
  loadMore?: LoadMoreControls & { scrollLabel?: string; labels?: LoadMoreLabels };
  scrollLabel?: string;
  scrollFade?: boolean;
  /** Defaults to wrapped text cells; false gives single-line clipped text with tooltip. */
  textWrap?: boolean;
  /** Opt-in local row/tree FLIP motion (uses TableMotionScopeContext to invalidate on account change). */
  rowMotion?: boolean;
};

const timestamp = /^\d{4}-\d{2}-\d{2}T/;

export function compareTableValues(left: unknown, right: unknown): number {
  if (typeof left === "string" && typeof right === "string" && timestamp.test(left) && timestamp.test(right)) {
    try {
      return Temporal.Instant.compare(Temporal.Instant.from(left), Temporal.Instant.from(right));
    } catch {
      const first = Date.parse(left), second = Date.parse(right);
      if (!Number.isNaN(first) && !Number.isNaN(second)) return first - second;
    }
  }
  return compareCellValues(left, right);
}

export function tableScrollContent(table: TableRef | null) {
  return table?.nativeElement.querySelector<HTMLDivElement>(".ant-table-content, .ant-table-body");
}

export function DataTable<Row extends object>(props: DataTableProps<Row> | LegacyTableProps) {
  if ("heads" in props) {
    const { heads, rows, empty = "暂无记录", rowProps, columnWidths, className = "", minWidth } = props;
    return <TextTable<{ cells: ReactNode[]; key: number }> className={className} pagination={false}
      locale={{ emptyText: empty }} columns={heads.map((title, index) => ({ title, width: columnWidths?.[index],
        render: (_, record) => record.cells[index] }))} dataSource={rows.map((cells, key) => ({ cells, key }))}
      onRow={({ key }) => rowProps?.(key) ?? {}}
      scroll={minWidth ? { x: minWidth } : undefined} />;
  }
  return <TypedDataTable<Row> {...props} />;
}

function TypedDataTable<Row extends object>(props: DataTableProps<Row>) {
  const {
    className, manualSorting = false, columns, tableRef, loadMore, onChange, expandable, onRow,
    scrollLabel: label, scrollFade = true, textWrap: textWrapProp, rowMotion: rowMotionProp, ...tableProps
  } = props;
  const defaults = useUiDefaults();
  const textWrap = textWrapProp ?? defaults.dataTableTextWrap ?? true;
  const rowMotion = rowMotionProp ?? defaults.dataTableRowMotion ?? false;
  const internalRef = useRef<TableRef>(null);
  const ref = tableRef ?? internalRef;
  const sortMotion = rowMotion && !manualSorting && !tableProps.virtual && Boolean(columns);
  const [sortRevision, setSortRevision] = useState(0);
  const sortInput = useRef<Event>(undefined);
  const captureRows = useTableRowMotion(ref, sortRevision, "local-table-sort", sortMotion ? "reorder" : "off");
  const expanded = expandable?.expandedRowKeys;
  const treeMotion = rowMotion && !tableProps.virtual && Boolean(expanded && !expandable?.expandedRowRender);
  const expansionRevision = JSON.stringify(expanded ?? []);
  const expandInput = useRef<MouseEvent>(undefined);
  const restoreExpandFocus = useRef<HTMLButtonElement>(undefined);
  const captureExpansion = useTableRowMotion(ref, expansionRevision, "tree-table", treeMotion ? "presence" : "off");

  const scrollLabel = label ?? loadMore?.scrollLabel;
  const showScrollFade = scrollFade && Boolean(label);
  const fixedBody = Boolean(tableProps.scroll?.y);
  useEffect(() => {
    if (!scrollLabel) return;
    const content = tableScrollContent(ref.current);
    if (!content) return;
    content.tabIndex = 0;
    content.setAttribute("role", "region");
    content.setAttribute("aria-label", scrollLabel);
    const stop = showScrollFade ? observeScrollEdges(content) : undefined;
    return () => {
      stop?.();
      content.removeAttribute("tabindex");
      content.removeAttribute("role");
      content.removeAttribute("aria-label");
    };
  }, [ref, scrollLabel, showScrollFade, fixedBody, tableProps.dataSource]);

  useLayoutEffect(() => {
    const trigger = restoreExpandFocus.current;
    restoreExpandFocus.current = undefined;
    if (trigger?.isConnected && document.activeElement === document.body) trigger.focus({ preventScroll: true });
  }, [expansionRevision]);

  const treeRow: TableProps<Row>["onRow"] = (record, index) => {
    const attributes = onRow?.(record, index);
    return {
      ...attributes,
      onClickCapture: (event) => {
        attributes?.onClickCapture?.(event);
        const trigger = event.target instanceof Element
          ? event.target.closest<HTMLButtonElement>("button.ant-table-row-expand-icon") : null;
        if (!trigger || !event.currentTarget.contains(trigger)) return;
        const native = event.nativeEvent;
        expandInput.current = native;
        restoreExpandFocus.current = trigger;
        queueMicrotask(() => {
          if (expandInput.current !== native) return;
          expandInput.current = undefined;
          restoreExpandFocus.current = undefined;
        });
      }
    };
  };

  const treeExpandable: TableProps<Row>["expandable"] = treeMotion ? {
    ...expandable,
    onExpandedRowsChange: (keys) => {
      const key = keys.find((id) => !(expanded ?? []).includes(id)) ?? expanded?.find((id) => !keys.includes(id));
      if (key !== undefined) captureExpansion(JSON.stringify(keys), expandInput.current, String(key));
      expandInput.current = undefined;
      expandable?.onExpandedRowsChange?.(keys);
    }
  } : expandable;

  function captureSort(event: Event) {
    sortInput.current = event;
    captureRows(sortRevision + 1, event);
    queueMicrotask(() => {
      if (sortInput.current !== event) return;
      sortInput.current = undefined;
      captureRows(sortRevision);
    });
  }

  const tableChange: TableProps<Row>["onChange"] = (...args) => {
    if (args[3].action === "sort" && sortInput.current) {
      sortInput.current = undefined;
      setSortRevision(sortRevision + 1);
    }
    onChange?.(...args);
  };

  const resolvedColumns = columns && (manualSorting ? columns : sortableColumns(columns, compareTableValues, sortMotion ? captureSort : undefined));
  return (
    <>
      <TextTable<Row>
        ref={scrollLabel || tableRef || loadMore || sortMotion || treeMotion ? ref : undefined}
        {...tableProps}
        onChange={sortMotion ? tableChange : onChange}
        expandable={treeExpandable}
        onRow={treeMotion ? treeRow : onRow}
        manualSorting
        textWrap={textWrap}
        columns={resolvedColumns}
        className={className}
      />
      {loadMore && <LoadMore {...loadMore} rows={tableProps.dataSource} />}
    </>
  );
}
