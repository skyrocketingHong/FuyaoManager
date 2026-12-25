import type { TableProps, TableRef } from 'antd';
import type { RefObject } from 'react';
import { DataTable as LibraryDataTable, LoadMoreLabelsContext, TableMotionScopeContext, compareTableValues, tableScrollContent } from 'fuyao-web-ui/tables';
import type { LoadMoreControls } from 'fuyao-web-ui/tables';
import { currentAuthGeneration } from '../lib/api/client';
import { t } from '../lib/i18n/index';

export { compareTableValues, tableScrollContent };
export type { LoadMoreControls };

type SortableTableProps<Row extends object> = TableProps<Row> & {
	manualSorting?: boolean;
	scrollLabel?: string;
	scrollFade?: boolean;
	tableRef?: RefObject<TableRef | null>;
	loadMore?: LoadMoreControls & { scrollLabel: string };
};

export default function DataTable<Row extends object>(props: SortableTableProps<Row>) {
	return (
		<TableMotionScopeContext.Provider value={currentAuthGeneration()}>
			<LoadMoreLabelsContext.Provider value={{
				loading: t('common.loading'),
				loadMore: t('common.loadMore'),
				allLoaded: (count) => t('common.allLoaded', { count })
			}}>
				<LibraryDataTable<Row> textWrap={false} rowMotion {...props} />
			</LoadMoreLabelsContext.Provider>
		</TableMotionScopeContext.Provider>
	);
}
