/**
 * AppearanceProvider: wraps the shared manager-ui PlatformTheme so library
 * tokens, entrance/surface motion, select sizing and overflow hints stay
 * identical to robot-platform while binding console locale, personal content
 * tint and edge-tint opacity preferences.
 */
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { App as AntApp } from 'antd';
import { PlatformTheme, platformThemeVariables } from 'manager-ui/theme';
import { UiDefaultsProvider, CalendarI18nProvider, type UiDefaults, type CalendarI18n } from 'manager-ui/forms';
import { createManagerUiDefaults, createManagerCalendarI18n } from '../lib/uiDefaults';
import { TableMotionScopeContext } from 'manager-ui/tables';
import { currentAuthGeneration } from '../lib/api/client';
import Icon from './icons/Icon';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import { i18nSnapshot, subscribeI18n } from '../lib/i18n/index';
import { subscribeTheme, themeSnapshot } from '../lib/theme/index';
import { appearanceTheme } from '../lib/theme/appearance';
import { useReducedMotion } from '../lib/ui/useReducedMotion';

export default function AppearanceProvider({ children }: { children: ReactNode }) {
	const { locale } = useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const { dark, accent, contentBackground, opacity } = useSyncExternalStore(subscribeTheme, themeSnapshot);
	const mode = dark ? 'dark' : 'light';
	const reducedMotion = useReducedMotion();
	const variables = useMemo(() => platformThemeVariables(mode, accent), [mode, accent]);
	const uiDefaults: UiDefaults = useMemo(() => ({
		...createManagerUiDefaults(),
		icons: {
			refresh: <Icon name="refreshCw" size={16} />,
			grip: <Icon name="gripVertical" size={16} />,
			sparkles: <Icon name="sparkles" size={16} />
		}
	}), [locale]);
	const calendarI18n: CalendarI18n = useMemo(() => createManagerCalendarI18n(), [locale]);
	const extraVariables = useMemo(() => {
		const local = appearanceTheme(mode, accent, contentBackground).variables;
		return {
			'--content-surface': local['--content-surface'],
			'--surface': local['--surface'],
			'--focus-ring': local['--focus-ring'],
			'--primary-border': local['--primary-border'],
			'--appearance-opacity': `${opacity}%`
		};
	}, [mode, accent, contentBackground, opacity]);

	return (
		<PlatformTheme
			mode={mode}
			variables={variables}
			locale={locale === 'zh-CN' ? zhCN : enUS}
			modal={{ classNames: { footer: 'dialog-actions' } }}
			reducedMotion={reducedMotion}
			extraVariables={extraVariables}
		>
			<UiDefaultsProvider value={uiDefaults}>
				<CalendarI18nProvider value={calendarI18n}>
					<TableMotionScopeContext.Provider value={currentAuthGeneration()}>
						<AntApp
							message={{ top: 16, maxCount: 3, stack: { threshold: 2 } }}
							notification={{ getContainer: () => document.body, top: 16, bottom: 16, maxCount: 3 }}
						>
							{children}
						</AntApp>
					</TableMotionScopeContext.Provider>
				</CalendarI18nProvider>
			</UiDefaultsProvider>
		</PlatformTheme>
	);
}
