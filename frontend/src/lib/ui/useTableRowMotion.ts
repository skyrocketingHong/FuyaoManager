import type { RefObject } from 'react';
import type { TableRef } from 'antd';
import { useTableRowMotion as useLibraryTableRowMotion, useTableEditMotion as useLibraryTableEditMotion } from 'fuyao-web-ui/tables';
import { currentAuthGeneration } from '../api/client';

type MotionMode = 'presence' | 'reorder' | 'query' | 'off';
type QueryState = 'loading' | 'ready' | 'failed';

export function useTableRowMotion(
	table: RefObject<TableRef | null>,
	revision: string | number,
	scope: string,
	mode: MotionMode = 'presence',
	queryState: QueryState = 'ready'
) {
	return useLibraryTableRowMotion(table, revision, scope, mode, queryState, currentAuthGeneration());
}

export function useTableEditMotion(table: RefObject<TableRef | null>, scope: string) {
	return useLibraryTableEditMotion(table, scope, currentAuthGeneration());
}
