// Adapted from robot-platform's modules/frontend-appearance/ui/src/AppearancePage.tsx.
import { useId, useSyncExternalStore } from 'react';
import { Button, ColorPicker, Segmented, Select, Slider, Switch } from 'antd';
import { skinDefinition, effectLevels, type EffectLevel } from 'manager-ui/theme';
import { ActionButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { GlassSettings, SkinPicker, PageTabs, ViewSwitchLabel, usePageHeader } from 'manager-ui/forms';
import Icon from '../../components/icons/Icon';
import { useNarrowSidebar } from '../../components/layout/sidebarMode';
import DateTimeSettings from './DateTimeSettings';
import DecorationSettings from './DecorationSettings';
import { Link } from 'react-router-dom';
import { sessionSnapshot, subscribeSession } from '../../lib/session';
import { queryChoice, usePageQuery } from '../../lib/navigation/query';
import { t } from '../../lib/i18n/index';
import {
	defaultTimePreferences,
	resetTimePreferences,
	subscribeTime,
	timeSnapshot
} from '../../lib/time/index';
import {
	accentPresets,
	defaultAppearance,
	resetAppearance,
	setAppearance,
	subscribeTheme,
	themeSnapshot,
	type ThemeMode
} from '../../lib/theme/index';
import { useFeedback } from '../../lib/ui/feedback';

function AccentSwatch({ color }: { color: string }) {
	return (
		<span className="appearance-swatch" style={{ backgroundColor: color }} aria-hidden="true" />
	);
}

function ColorControl({
	label,
	color,
	onChange
}: {
	label: string;
	color: string;
	onChange: (value: string) => void;
}) {
	const hex = color.toUpperCase();
	return (
		<ColorPicker
			value={color}
			format="hex"
			disabledAlpha
			classNames={{ popup: { container: 'appearance-color-popup' } }}
			onChange={(value) => onChange(value.toHexString())}
		>
			<Button aria-label={`${label} ${hex}`} className="appearance-color-trigger">
				<AccentSwatch color={color} />
				<code>{hex}</code>
			</Button>
		</ColorPicker>
	);
}

export default function AppearancePage() {
	const appearance = useSyncExternalStore(subscribeTheme, themeSnapshot);
	const narrow = useNarrowSidebar();
	const time = useSyncExternalStore(subscribeTime, timeSnapshot);
	const feedback = useFeedback();
	const id = useId();
	const modeLabel = `${id}-mode`;
	const accentLabel = `${id}-accent`;
	const backgroundLabel = `${id}-background`;
	const transparencyLabel = `${id}-transparency`;
	const sidebarHoverId = `${id}-sidebar-hover`;
	const tint = appearance.contentBackground;
	const isDefault = !appearance.glass && !appearance.glassAccent && !appearance.glassEffects && !appearance.glassMode &&
		!appearance.skin && !appearance.skinAccent && !appearance.effects && appearance.mode === defaultAppearance.mode &&
		appearance.accent === defaultAppearance.accent &&
		tint === defaultAppearance.contentBackground &&
		appearance.opacity === defaultAppearance.opacity &&
		appearance.sidebarHoverExpand === defaultAppearance.sidebarHoverExpand &&
		time.timezone === defaultTimePreferences.timezone &&
		time.preset === defaultTimePreferences.preset &&
		time.dateFormat === defaultTimePreferences.dateFormat &&
		time.dateTimeFormat === defaultTimePreferences.dateTimeFormat;
	const skinOptions = skinDefinition(appearance.skin);
	const currentPreset = accentPresets.find((preset) => preset.color === appearance.accent);
	const reset = (
		<ActionButton
			disabledReason={isDefault ? t('appearance.usingDefaults') : undefined}
			icon={<Icon name="refreshCw" size={16} />}
			onClick={() => {
				resetAppearance();
				resetTimePreferences();
				feedback.open({
					id: 'appearance-reset',
					type: 'success',
					content: t('appearance.defaultsRestored')
				});
			}}
		>
			{t('appearance.reset')}
		</ActionButton>
	);
	const admin = useSyncExternalStore(subscribeSession, sessionSnapshot).user?.platformRole === 'admin';
	const [params, setParams] = usePageQuery();
	const tab = queryChoice(params, 'tab', ['appearance', 'time', 'decorations'], 'appearance');
	const tabs = <PageTabs ariaLabel={t('nav.appearance')} value={tab}
		options={[
			{ value: 'appearance', label: t('appearance.interface') },
			{ value: 'time', label: t('datetime.title') },
			{ value: 'decorations', label: t('appearance.decorations') }
		]}
		onChange={(value) => setParams({ tab: value === 'appearance' ? null : value })} />;
	const actions = tab === 'decorations'
		? admin && <Link to="/updates">{t('updates.updatePackLink')}</Link>
		: reset;
	const inHeader = usePageHeader({ leading: tabs, actions });

	return (
		<div className="page-stack appearance-page">
			{!inHeader && <div className="table-panel-header">{tabs}{actions}</div>}
			{tab === 'appearance' && <Panel flush={false}>
				<div className="appearance-settings">
					<div className="appearance-setting">
						<span className="appearance-setting-label">{t('appearance.skin')}</span>
						<div className="appearance-setting-controls">
							<SkinPicker label={t('appearance.skin')} value={appearance.skin}
								labels={{ 'liquid-glass': t('appearance.glass.glass'), standard: t('appearance.standard'), 'navy-tech': t('appearance.navy') }}
								accent={skinOptions.glass ? appearance.glassAccent : appearance.skinAccent}
								onAccentChange={(skinAccent) => setAppearance(skinOptions.glass ? { glassAccent: skinAccent } : { skinAccent })}
								colorLabels={{ label: skinOptions.glass ? t('appearance.glass.glassColors') : t('appearance.techColors'),
									blue: skinOptions.glass ? t('appearance.glass.crystal') : t('appearance.ice'), rose: t('appearance.glass.rose'),
									teal: t('appearance.teal'), gold: t('appearance.amber'), violet: t('appearance.violet'),
									ocean: t('appearance.ocean'), cyan: t('appearance.cyan'), jade: t('appearance.jade'),
									silver: t('appearance.silver'), custom: t('appearance.custom') }}
								onChange={(skin) => setAppearance({ skin })} />
						</div>
					</div>
					{skinOptions.effects && <div className="appearance-setting">
						<span className="appearance-setting-label">{t('appearance.effects')}</span>
						<div className="appearance-setting-controls">
							<Segmented<EffectLevel> aria-label={t('appearance.effects')} value={(skinOptions.glass ? appearance.glassEffects : appearance.effects) ?? 'standard'}
								options={effectLevels.map(value => ({ value, label: t(`appearance.effects.${value}`) }))}
								onChange={effects => setAppearance(skinOptions.glass ? { glassEffects: effects } : { effects })} />
						</div>
					</div>}
					<div className="appearance-setting">
						<span id={modeLabel} className="appearance-setting-label">
							{t('appearance.mode')}
						</span>
						<div className="appearance-setting-controls">
							<Segmented<ThemeMode>
								name={modeLabel}
								disabled={!!skinOptions.fixedMode}
								aria-labelledby={modeLabel}
								value={appearance.mode}
								classNames={{ root: 'appearance-segmented', label: 'appearance-segmented-label', item: 'view-switch-item' }}
								options={[
									{
										value: 'system',
										label: <ViewSwitchLabel active={appearance.mode === 'system'}>{t('appearance.system')}</ViewSwitchLabel>,
										icon: <Icon name="monitor" size={16} />
									},
									{
										value: 'light',
										label: <ViewSwitchLabel active={appearance.mode === 'light'}>{t('appearance.light')}</ViewSwitchLabel>,
										icon: <Icon name="sun" size={16} />
									},
									{ value: 'dark', label: <ViewSwitchLabel active={appearance.mode === 'dark'}>{t('appearance.dark')}</ViewSwitchLabel>, icon: <Icon name="moon" size={16} /> }
								]}
								onChange={(mode) => setAppearance({ mode })}
							/>
							{skinOptions.fixedMode && <span className="subtle">{t('appearance.darkOnly')}</span>}
						</div>
					</div>
					{!skinOptions.accents && <div className="appearance-setting">
						<span id={accentLabel} className="appearance-setting-label">{t('appearance.accent')}</span>
						<div className="appearance-setting-controls">
							<Select
								aria-labelledby={accentLabel}
								className="appearance-accent-select"
								value={currentPreset?.color ?? 'custom'}
								options={[
									...accentPresets.map(({ name, color }) => ({
										label: t(`appearance.color.${name}`),
										value: color
									})),
									...(currentPreset
										? []
										: [{ label: t('appearance.custom'), value: 'custom', disabled: true }])
								]}
								optionRender={({ label, value }) => (
									<span className="appearance-color-option">
										<AccentSwatch color={value === 'custom' ? appearance.accent : String(value)} />
										{label}
									</span>
								)}
								onChange={(accent) => setAppearance({ accent })}
							/>
							<ColorControl
								label={t('appearance.custom')}
								color={appearance.accent}
								onChange={(accent) => setAppearance({ accent })}
							/>
						</div>
					</div>}
					{skinOptions.glass && <GlassSettings mode={appearance.dark ? 'dark' : 'light'}
						value={appearance.glass} accent={appearance.glassAccent} effects={appearance.glassEffects}
						label={key => t(`appearance.glass.${key}`)} onApply={glass => setAppearance({ glass })} />}
					<div className="appearance-setting">
						<span id={backgroundLabel} className="appearance-setting-label">
							{t('appearance.background')}
						</span>
						<div className="appearance-setting-controls">
							<Segmented
								name={backgroundLabel}
								aria-labelledby={backgroundLabel}
								value={tint === null ? 'theme' : 'custom'}
								classNames={{ root: 'appearance-segmented', label: 'appearance-segmented-label', item: 'view-switch-item' }}
								options={[
									{ value: 'theme', label: <ViewSwitchLabel active={tint === null}>{t('appearance.backgroundFollow')}</ViewSwitchLabel> },
									{ value: 'custom', label: <ViewSwitchLabel active={tint !== null}>{t('appearance.backgroundCustom')}</ViewSwitchLabel> }
								]}
								onChange={(background) =>
									setAppearance({
										contentBackground: background === 'theme' ? null : appearance.accent
									})
								}
							/>
							{tint !== null && (
								<ColorControl
									label={t('appearance.backgroundPick')}
									color={tint}
									onChange={(contentBackground) => setAppearance({ contentBackground })}
								/>
							)}
						</div>
					</div>
					<div className="appearance-setting">
						<span id={transparencyLabel} className="appearance-setting-label">
							{t('appearance.transparency')}
						</span>
						<div className="appearance-transparency-control">
							<Slider
								min={0}
								max={100}
								value={appearance.opacity}
								ariaLabelledByForHandle={transparencyLabel}
								ariaValueTextFormatterForHandle={(value) => `${value}%`}
								tooltip={{ open: false }}
								onChange={(opacity) => setAppearance({ opacity })}
							/>
							<span className="appearance-transparency-value" aria-hidden="true">
								{appearance.opacity}%
							</span>
						</div>
					</div>
					{!narrow && (
						<div className="appearance-setting">
							<label htmlFor={sidebarHoverId} className="appearance-setting-label">
								{t('appearance.sidebarHoverExpand')}
							</label>
							<div className="appearance-setting-controls">
								<Switch
									id={sidebarHoverId}
									checked={appearance.sidebarHoverExpand}
									onChange={(sidebarHoverExpand) => setAppearance({ sidebarHoverExpand })}
								/>
							</div>
						</div>
					)}
				</div>
			</Panel>}
			{tab === 'time' && <DateTimeSettings />}
			{tab === 'decorations' && <DecorationSettings />}
		</div>
	);
}
