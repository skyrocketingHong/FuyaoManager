/**
 * Registers manager-ui host-level label, motion and error-formatting defaults
 * from the console dictionary. Works both inside UiDefaultsProvider and in
 * isolated component renders without an AppearanceProvider ancestor.
 */
import { setCalendarI18nFallback, setUiDefaultsFallback, type CalendarI18n, type UiDefaults } from 'manager-ui/forms';
import { i18nSnapshot, t, type MessageKey } from './i18n/index';
import { formatAiErrorMessage } from './i18n/errors';

export function createManagerUiDefaults(): UiDefaults {
	return {
		labels: {
			loading: t('common.loading'),
			loadMore: t('common.loadMore'),
			allLoaded: (count) => t('common.allLoaded', { count }),
			refresh: t('common.refresh'),
			retry: t('common.retry'),
			buildDetails: t('common.buildDetails'),
			versionDetails: (version) => t('common.versionDetails', { version }),
			aiFailed: t('ai.failed'),
			reorder: {
				instructions: t('reorder.instructions'),
				handle: ({ name, position, total }) => t('reorder.handle', { name, position, total }),
				moveToPosition: (position) => t('reorder.moveToPosition', { position })
			},
			reorderMessages: {
				cancelled: (name) => t('reorder.cancelled', { name }),
				dropped: (name, position, total) => t('reorder.dropped', { name, position, total }),
				picked: (name, position, total) => t('reorder.picked', { name, position, total }),
				moved: (name, position, total) => t('reorder.moved', { name, position, total })
			}
		},
		inlineDialogTitleSpace: true,
		dataTableRowMotion: true,
		dataTableTextWrap: true,
		formatAiError: formatAiErrorMessage
	};
}

export function createManagerCalendarI18n(): CalendarI18n {
	return {
		locale: i18nSnapshot().locale,
		t: (key, vars) => t(key as MessageKey, vars)
	};
}

setUiDefaultsFallback(createManagerUiDefaults);
setCalendarI18nFallback(createManagerCalendarI18n);
