import { textColumns } from './TableText';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Table, type TableProps, type TableRef } from 'antd';
import { observeScrollEdges } from '../lib/ui/scrollFade';
import { useTableRowMotion } from '../lib/ui/useTableRowMotion';
import { parseBrowserTimestamp } from '../lib/time/index';
import { Temporal } from '../lib/time/temporal';
import LoadMore, { type LoadMoreControls } from './LoadMore';

type SortableTableProps<Row extends object> = TableProps<Row> & {
	manualSorting?: boolean;
	scrollLabel?: string;
	scrollFade?: boolean;
	tableRef?: RefObject<TableRef | null>;
	loadMore?: LoadMoreControls & { scrollLabel: string };
};
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function compareTableValues(left: unknown, right: unknown): number {
	if (left === null || left === undefined) return right === null || right === undefined ? 0 : 1;
	if (right === null || right === undefined) return -1;
	if (typeof left === 'number' && typeof right === 'number') return left - right;
	if (typeof left === 'boolean' && typeof right === 'boolean') return Number(left) - Number(right);
	const a = Array.isArray(left) ? left.join(', ') : String(left);
	const b = Array.isArray(right) ? right.join(', ') : String(right);
	if (/^\d{4}-\d{2}-\d{2}T/.test(a) && /^\d{4}-\d{2}-\d{2}T/.test(b)) {
		const first = parseBrowserTimestamp(a);
		const second = parseBrowserTimestamp(b);
		if (first && second) return Temporal.Instant.compare(first, second);
	}
	return collator.compare(a, b);
}

function indexedValue(row: object, dataIndex: string | number | readonly (string | number)[]): unknown {
	const path = Array.isArray(dataIndex) ? dataIndex : [dataIndex];
	return path.reduce<unknown>((value, key) => value && typeof value === 'object' ? (value as Record<string | number, unknown>)[key] : undefined, row);
}

function sortableColumns<Row extends object>(
	columns: NonNullable<TableProps<Row>['columns']>,
	captureSort?: (event: Event) => void
): NonNullable<TableProps<Row>['columns']> {
	return columns.map((column) => {
		if ('children' in column) return { ...column, children: sortableColumns(column.children, captureSort) };
		if (column.sorter === undefined && column.dataIndex !== undefined) {
			const index = column.dataIndex as string | number | readonly (string | number)[];
			column = { ...column, sorter: (left, right) => compareTableValues(indexedValue(left, index), indexedValue(right, index)) };
		}
		const sorter = column.sorter;
		const local = typeof sorter === 'function' || (sorter && typeof sorter === 'object' && typeof sorter.compare === 'function');
		if (!captureSort || !local) return column;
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
						if (event.key === 'Enter') captureSort(event.nativeEvent);
					}
				};
			}
		};
	});
}

export function tableScrollContent(table: TableRef | null) {
	return table?.nativeElement.querySelector<HTMLDivElement>('.ant-table-content, .ant-table-body');
}

// robot-platform's libraries/ui/DataTable.tsx uses small tables and a shared surface.
// Keep the manager's typed rows, stable keys, sorting, and server pagination.
export default function DataTable<Row extends object>(props: SortableTableProps<Row>) {
	const {
		className,
		manualSorting = false,
		columns,
		tableRef,
		loadMore,
		onChange,
		expandable,
		onRow,
		scrollLabel: label,
		scrollFade = true,
		...tableProps
	} = props;
	const internalRef = useRef<TableRef>(null);
	const ref = tableRef ?? internalRef;
	const sortMotion = !manualSorting && !tableProps.virtual && Boolean(columns);
	const [sortRevision, setSortRevision] = useState(0);
	const sortInput = useRef<Event>(undefined);
	const captureRows = useTableRowMotion(ref, sortRevision, 'local-table-sort', sortMotion ? 'reorder' : 'off');
	const expanded = expandable?.expandedRowKeys;
	const treeMotion = !tableProps.virtual && Boolean(expanded && !expandable?.expandedRowRender);
	const expansionRevision = JSON.stringify(expanded ?? []);
	const expandInput = useRef<MouseEvent>(undefined);
	const restoreExpandFocus = useRef<HTMLButtonElement>(undefined);
	const captureExpansion = useTableRowMotion(ref, expansionRevision, 'tree-table', treeMotion ? 'presence' : 'off');

	const scrollLabel = label ?? loadMore?.scrollLabel;
	const showScrollFade = scrollFade && Boolean(label);
	const fixedBody = Boolean(tableProps.scroll?.y);
	useEffect(() => {
		if (!scrollLabel) return;
		const content = tableScrollContent(ref.current);
		if (!content) return;
		// The Table API styles this scroll container but doesn't expose its DOM attributes.
		content.tabIndex = 0;
		content.setAttribute('role', 'region');
		content.setAttribute('aria-label', scrollLabel);
		const stop = showScrollFade ? observeScrollEdges(content) : undefined;
		return () => {
			stop?.();
			content.removeAttribute('tabindex');
			content.removeAttribute('role');
			content.removeAttribute('aria-label');
		};
	}, [ref, scrollLabel, showScrollFade, fixedBody]);

	useLayoutEffect(() => {
		const trigger = restoreExpandFocus.current;
		restoreExpandFocus.current = undefined;
		if (trigger?.isConnected && document.activeElement === document.body) trigger.focus({ preventScroll: true });
	}, [expansionRevision]);

	const treeRow: TableProps<Row>['onRow'] = (record, index) => {
		const attributes = onRow?.(record, index);
		return {
			...attributes,
			onClickCapture: (event) => {
				attributes?.onClickCapture?.(event);
				const trigger = event.target instanceof Element
					? event.target.closest<HTMLButtonElement>('button.ant-table-row-expand-icon') : null;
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

	const treeExpandable: TableProps<Row>['expandable'] = treeMotion ? {
		...expandable,
		onExpandedRowsChange: (keys) => {
			const key = keys.find((id) => !expanded?.includes(id)) ?? expanded?.find((id) => !keys.includes(id));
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

	const tableChange: TableProps<Row>['onChange'] = (...args) => {
		if (args[3].action === 'sort' && sortInput.current) {
			sortInput.current = undefined;
			setSortRevision(sortRevision + 1);
		}
		onChange?.(...args);
	};

	return (
		<>
			<Table<Row>
				ref={scrollLabel || tableRef || loadMore || sortMotion || treeMotion ? ref : undefined}
				size="small"
				{...tableProps}
				onChange={sortMotion ? tableChange : onChange}
				expandable={treeExpandable}
				onRow={treeMotion ? treeRow : onRow}
				sortDirections={['ascend', 'descend']}
				tableLayout={tableProps.tableLayout ?? 'fixed'}
				columns={columns && textColumns(manualSorting ? columns : sortableColumns(columns, sortMotion ? captureSort : undefined))}
				className={['data-table', className].filter(Boolean).join(' ')}
			/>
			{loadMore && <LoadMore {...loadMore} rows={tableProps.dataSource} />}
		</>
	);
}
