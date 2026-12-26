import type { TableProps } from "antd";

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function compareCellValues(left: unknown, right: unknown): number {
  if (left === null || left === undefined) return right === null || right === undefined ? 0 : 1;
  if (right === null || right === undefined) return -1;
  if (typeof left === "number" && typeof right === "number") return left - right;
  if (typeof left === "boolean" && typeof right === "boolean") return Number(left) - Number(right);
  const a = Array.isArray(left) ? left.join(", ") : String(left);
  const b = Array.isArray(right) ? right.join(", ") : String(right);
  return collator.compare(a, b);
}

type DataIndex = string | number | readonly (string | number)[];

function indexedValue(row: unknown, dataIndex: DataIndex): unknown {
  const path = Array.isArray(dataIndex) ? dataIndex : [dataIndex];
  return path.reduce<unknown>((value, key) => value && typeof value === "object"
    ? (value as Record<string | number, unknown>)[key as string | number] : undefined, row);
}

/** Missing dataIndex leaves a render-only column unsorted. An explicit false always wins. */
export function indexedSorter(index: DataIndex, compare = compareCellValues) {
  return (left: unknown, right: unknown) => compare(indexedValue(left, index), indexedValue(right, index));
}

export function sortableColumns<Row extends object>(
  columns: NonNullable<TableProps<Row>["columns"]>,
  compare = compareCellValues,
  captureSort?: (event: Event) => void,
): NonNullable<TableProps<Row>["columns"]> {
  return columns.map((column) => {
    if ("children" in column && column.children) return { ...column, children: sortableColumns(column.children, compare, captureSort) };
    if ("dataIndex" in column && column.dataIndex !== undefined && column.sorter === undefined) {
      column = { ...column, sorter: indexedSorter(column.dataIndex as DataIndex, compare) };
    }
    if (!captureSort) return column;
    const sorter = column.sorter;
    const local = typeof sorter === "function" || (sorter && typeof sorter === "object" && typeof sorter.compare === "function");
    if (!local) return column;
    const onHeaderCell = column.onHeaderCell;
    return {
      ...column,
      onHeaderCell: (header) => {
        const cell = onHeaderCell?.(header);
        return {
          ...cell,
          onClickCapture: (event) => {
            cell?.onClickCapture?.(event);
            captureSort(event.nativeEvent);
          },
          onKeyDownCapture: (event) => {
            cell?.onKeyDownCapture?.(event);
            if (event.key === "Enter") captureSort(event.nativeEvent);
          }
        };
      }
    };
  });
}
