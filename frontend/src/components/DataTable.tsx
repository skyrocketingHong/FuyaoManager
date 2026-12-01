import { useEffect, useRef, type RefObject } from 'react';
import { Table, type TableProps, type TableRef } from 'antd';
import { observeScrollEdges } from '../lib/ui/scrollFade';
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

function sortableColumns<Row extends object>(columns: NonNullable<TableProps<Row>['columns']>): NonNullable<TableProps<Row>['columns']> {
	return columns.map((column) => {
		if ('children' in column && column.children) return { ...column, children: sortableColumns(column.children) };
		if (!('dataIndex' in column) || column.dataIndex === undefined || column.sorter !== undefined) return column;
		const index = column.dataIndex as string | number | readonly (string | number)[];
		return { ...column, sorter: (left: Row, right: Row) => compareTableValues(indexedValue(left, index), indexedValue(right, index)) };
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
		scrollLabel: label,
		scrollFade = true,
		...tableProps
	} = props;
	const internalRef = useRef<TableRef>(null);
	const ref = tableRef ?? internalRef;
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

	return (
		<>
			<Table<Row>
				ref={scrollLabel || tableRef || loadMore ? ref : undefined}
				size="small"
				{...tableProps}
				sortDirections={['ascend', 'descend']}
				columns={columns && !manualSorting ? sortableColumns(columns) : columns}
				className={['data-table', className].filter(Boolean).join(' ')}
			/>
			{loadMore && <LoadMore {...loadMore} tableRef={ref} rows={tableProps.dataSource} />}
		</>
	);
}
