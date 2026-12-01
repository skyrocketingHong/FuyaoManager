/**
 * AppearanceProvider: one computation feeds both the antd ConfigProvider
 * theme and the semantic CSS custom properties, so component tokens and
 * hand-written shell styles never drift apart. The mode comes from the
 * persisted day/night store; locale feeds the antd locale pack.
 */
import { useLayoutEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { App as AntApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import { i18nSnapshot, subscribeI18n } from '../lib/i18n/index';
import { subscribeTheme, themeSnapshot } from '../lib/theme/index';
import { appearanceTheme } from '../lib/theme/appearance';
import { useReducedMotion } from '../lib/ui/useReducedMotion';

export default function AppearanceProvider({ children }: { children: ReactNode }) {
	const { locale } = useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const { dark, accent, contentBackground, transparency } = useSyncExternalStore(subscribeTheme, themeSnapshot);
	const mode = dark ? 'dark' : 'light';
	const reducedMotion = useReducedMotion();
	const appearance = useMemo(
		() => appearanceTheme(mode, accent, contentBackground),
		[mode, accent, contentBackground]
	);

	useLayoutEffect(() => {
		const root = document.documentElement;
		root.classList.toggle('dark', mode === 'dark');
		root.style.colorScheme = mode;
		for (const [name, value] of Object.entries(appearance.variables)) {
			if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
		}
	}, [appearance, mode]);

	useLayoutEffect(() => {
		const rootStyle = document.documentElement.style;
		rootStyle.setProperty('--appearance-transparency', `${transparency}%`);
		rootStyle.setProperty('--appearance-blur-scale', String((240 - transparency) / 200));
	}, [transparency]);

	return (
		<ConfigProvider
			locale={locale === 'zh-CN' ? zhCN : enUS}
			theme={reducedMotion ? { ...appearance.config, token: { ...appearance.config.token, motion: false } } : appearance.config}
			modal={{ classNames: { footer: 'dialog-actions' } }}
		>
			<AntApp>{children}</AntApp>
		</ConfigProvider>
	);
}
