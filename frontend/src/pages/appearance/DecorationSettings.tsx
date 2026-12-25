import { ReorderFeedback, ReorderHandle, useReorder } from 'manager-ui/buttons';
import { TablePanel } from 'manager-ui/cards';
import { InlineMeta, MetaStack } from 'manager-ui/indicators';
import { DataTable, TableText, useTableEditMotion } from 'manager-ui/tables';
// Schedule table adapted from robot-platform/modules/frontend-appearance/ui/src/DecorationSettings.tsx.
import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Popconfirm, Select, Switch, Input, type InputRef, type RefSelectProps, type TableProps, type TableRef } from 'antd';
import { effectLabel, presetLabel, presetRules, type DecorationEffect } from '../../lib/ui/decorationCatalog';
import Icon from '../../components/icons/Icon';
import { i18nSnapshot, subscribeI18n, t } from '../../lib/i18n/index';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import {
	decorationState, resetDecorationRules, subscribeDecoration, updateDecorationDisplay, updateDecorationRules
} from '../../lib/ui/decorationPreferences';
import type { DecorationRuntime } from '../../lib/ui/decorationRuntime';
import { calendarFrequencies } from 'fuyao-decorations/calendar';
import { sameDecorationSchedule, type DecorationRule, type DecorationSchedule } from 'fuyao-decorations/schedule';
import type { ManualDecorationItem } from 'fuyao-decorations/display';
import { DecorationRuleForm, decorationScheduleLabel } from './DecorationRuleForm';
import { useCalendarI18n } from 'manager-ui/forms';
import './decoration-settings.css';

export default function DecorationSettings({ effects }: { effects?: readonly DecorationEffect[] }) {
	const { rules, runtime, scheduleEnabled, manualEnabled, manualItems } = useSyncExternalStore(subscribeDecoration, decorationState);
	const available = effects ?? runtime?.effects;
	if (!available?.length || !runtime) return null;
	return (
		<div className="decoration-display-sections">
			<ManualDisplayPanel effects={available} manualEnabled={manualEnabled} manualItems={manualItems} />
			<DecorationScheduleTable effects={available} rules={rules} scheduleEnabled={scheduleEnabled}
				mountDecorationCalendar={runtime.mountDecorationCalendar} />
		</div>
	);
}

function newManualItemId() {
	return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function ManualDisplayPanel({ effects, manualEnabled, manualItems }: {
	effects: readonly DecorationEffect[];
	manualEnabled: boolean;
	manualItems: readonly ManualDecorationItem[];
}) {
	const { locale } = useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const selectId = useId();
	const [selected, setSelected] = useState<string>();
	const canReorder = manualItems.length > 1;
	const reorder = useReorder(canReorder, (from, to) => {
		const item = manualItems[from];
		if (!item) return;
		const ordered = [...manualItems];
		ordered.splice(from, 1);
		ordered.splice(to, 0, item);
		updateDecorationDisplay({ manualItems: ordered });
	});
	const used = new Set(manualItems.map(item => item.effect));
	const options = effects.filter(effect => !used.has(effect.id))
		.map(effect => ({ value: effect.id, label: effectLabel(effect) }))
		.sort((left, right) => left.label.localeCompare(right.label, locale));
	const labelFor = (id: string) => {
		const effect = effects.find(entry => entry.id === id);
		return effect ? effectLabel(effect) : t('decoration.unavailableEffect', { effect: id });
	};
	const rows = manualItems.map((item, index) => ({ item, index, name: labelFor(item.effect) }));
	type ManualRow = (typeof rows)[number];
	const columns: NonNullable<TableProps<ManualRow>['columns']> = [
		{ title: t('decoration.effect'), key: 'effect', render: (_, row) => row.name },
		{
			title: t('decoration.enabled'), key: 'enabled', width: 88, render: (_, { item, index }) => (
				<Switch checked={item.enabled !== false} aria-label={t('decoration.enableManual', { position: index + 1 })}
					onChange={enabled => updateDecorationDisplay({
						manualItems: manualItems.map(entry => entry.id === item.id ? { ...entry, enabled } : entry)
					})} />
			)
		},
		{
			title: t('admin.actions'), key: 'actions', width: 110, render: (_, { item, name }) => (
				<Popconfirm title={t('decoration.removeManualConfirm', { name })} okText={t('common.delete')}
					cancelText={t('common.cancel')} okButtonProps={{ danger: true }}
					onConfirm={() => updateDecorationDisplay({ manualItems: manualItems.filter(entry => entry.id !== item.id) })}>
					<Button type="link" size="small" danger aria-label={t('decoration.removeManualItem', { name })}>{t('common.delete')}</Button>
				</Popconfirm>
			)
		}
	];
	if (canReorder) columns.unshift({
		title: <span className="sr-only">{t('decoration.reorder')}</span>, key: 'reorder', width: 48, align: 'center',
		render: (_, { name, index }) => <ReorderHandle reorder={reorder} name={name} index={index} total={manualItems.length} />
	});
	return (
		<TablePanel className="decoration-manual-panel" title={t('decoration.manualTitle')} contentRef={reorder.listRef}
			tags={<span className="subtle">{t('decoration.ruleCount', { count: manualItems.length })}</span>}
			actions={<div className="control-group">
				<div className="control-group decoration-switch-control">
					<span>{t('decoration.manualSwitch')}</span>
					<Switch checked={manualEnabled} aria-label={t('decoration.manualSwitch')}
						onChange={enabled => updateDecorationDisplay({ manualEnabled: enabled })} />
				</div>
				<Select id={selectId} aria-label={t('decoration.manualSelectEffect')} placeholder={t('decoration.manualSelectEffect')}
					value={selected} onChange={value => setSelected(value)} options={options} showSearch optionFilterProp="label"
					virtual={false} className="decoration-manual-select" />
				<Button icon={<Icon name="plus" size={16} />} disabled={!selected}
					onClick={() => {
						if (!selected) return;
						updateDecorationDisplay({ manualItems: [...manualItems, { id: newManualItemId(), effect: selected, enabled: true }] });
						setSelected(undefined);
					}}>{t('decoration.addManual')}</Button>
			</div>}>
			{canReorder && <ReorderFeedback reorder={reorder} />}
			<DataTable title={() => <span className="subtle">{t('decoration.manualHint')}</span>}
				dataSource={rows} columns={columns} rowKey={({ item }) => item.id} pagination={false}
				scroll={{ x: 640 }} scrollLabel={t('decoration.manualTitle')}
				onRow={canReorder ? () => ({ className: 'reorder-item' }) : undefined}
				locale={{ emptyText: t('decoration.manualEmpty') }} />
		</TablePanel>
	);
}

type CalendarProps = {
	effects: readonly DecorationEffect[];
	rules: readonly DecorationRule[];
	mountDecorationCalendar: DecorationRuntime['mountDecorationCalendar'];
};

function DecorationCalendar({ effects, rules, mountDecorationCalendar }: CalendarProps) {
	const { locale } = useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const host = useRef<HTMLDivElement>(null);
	const widget = useRef<{ locale: string; mount: typeof mountDecorationCalendar; handle: ReturnType<typeof mountDecorationCalendar> }>(null);
	const labels = useMemo(() => new Map(effects.map(effect => [effect.id, effectLabel(effect)])), [effects, locale]);

	useLayoutEffect(() => {
		if (!host.current) return;
		if (widget.current?.locale === locale && widget.current.mount === mountDecorationCalendar) {
			widget.current.handle.update({ rules, labels });
		} else {
			widget.current?.handle.destroy();
			widget.current = { locale, mount: mountDecorationCalendar, handle: mountDecorationCalendar(host.current, { rules, labels, locale }) };
		}
	}, [rules, labels, locale, mountDecorationCalendar]);
	useLayoutEffect(() => () => {
		widget.current?.handle.destroy();
		widget.current = null;
	}, []);
	return <div ref={host} className="decoration-calendar" />;
}

const scheduleKinds = ['always', 'holiday', 'solar-term', 'period'] as const;

function scheduleKind(schedule: DecorationSchedule) {
	if (schedule.mode === 'calendar') return schedule.repeat;
	if (schedule.mode === 'custom') return 'once';
	return schedule.mode;
}

function DecorationScheduleTable({ effects, rules, mountDecorationCalendar, scheduleEnabled }: CalendarProps & { scheduleEnabled: boolean }) {
	const { locale } = useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const [editor, setEditor] = useState<{ open: boolean; trigger: HTMLElement; rule?: DecorationRule }>();
	const [expanded, setExpanded] = useState(false);
	const [search, setSearch] = useState('');
	const [status, setStatus] = useState<'enabled' | 'disabled'>();
	const [effect, setEffect] = useState<string>();
	const [kind, setKind] = useState<ReturnType<typeof scheduleKind>>();
	const searchInput = useRef<InputRef>(null);
	const statusSelect = useRef<RefSelectProps>(null);
	const addButton = useRef<HTMLButtonElement>(null);
	const tableRef = useRef<TableRef>(null);
	const scheduleId = useId();
	const captureEdit = useTableEditMotion(tableRef, 'decoration-rules');
	const confirm = useConfirmDialog();
	const term = search.trim().toLocaleLowerCase(locale);
	const filtering = Boolean(term || status || effect || kind);
	const canReorder = expanded && !filtering && rules.length > 1;
	const reorder = useReorder(canReorder, (from, to) => {
		const rule = rules[from];
		updateDecorationRules((current) => {
			if (current !== rules || !rule) return current;
			const ordered = [...current];
			ordered.splice(from, 1);
			ordered.splice(to, 0, rule);
			return ordered;
		});
	});
	const calendarI18n = useCalendarI18n();
	const effectsById = useMemo(() => new Map(effects.map(item => [item.id, item])), [effects]);
	const labelFor = (id: string) => {
		const item = effectsById.get(id);
		return item ? effectLabel(item) : t('decoration.unavailableEffect', { effect: id });
	};
	const rows = rules.map((rule, index) => {
		const matchingPreset = effectsById.get(rule.effect)?.presets?.find(item => sameDecorationSchedule(item.schedule, rule.schedule));
		return {
			rule,
			index,
			name: labelFor(rule.effect),
			schedule: decorationScheduleLabel(rule.schedule, calendarI18n),
			preset: matchingPreset && presetLabel(matchingPreset),
			range: rule.dateRange && t('decoration.range', rule.dateRange)
		};
	});
	type RuleRow = (typeof rows)[number];
	const visibleRows = rows.filter(row =>
		(!status || row.rule.enabled === (status === 'enabled')) &&
		(!effect || row.rule.effect === effect) &&
		(!kind || scheduleKind(row.rule.schedule) === kind) &&
		(!term || [row.name, row.preset, row.schedule, row.range].some(value => value?.toLocaleLowerCase(locale).includes(term))));
	const effectOptions = new Map(rows.map(row => [row.rule.effect, row.name]));
	if (effect && !effectOptions.has(effect)) effectOptions.set(effect, labelFor(effect));

	const deleteRule = async ({ rule, index, name }: RuleRow) => {
		const accepted = await confirm({
			title: t('decoration.deleteTitle', { position: index + 1 }),
			content: t('decoration.deleteBody', { effect: name }),
			okText: t('common.delete'),
			okButtonProps: { danger: true }
		});
		if (accepted) {
			addButton.current?.focus({ preventScroll: true });
			captureEdit();
			updateDecorationRules((current) => current.filter(({ id }) => id !== rule.id));
		}
	};
	const resetSchedule = async () => {
		const accepted = await confirm({
			title: t('decoration.resetTitle'),
			content: t('decoration.resetBody'),
			okText: t('decoration.reset'),
			okButtonProps: { danger: true }
		});
		if (accepted) {
			captureEdit();
			resetDecorationRules();
		}
	};
	const missingPresets = (current: readonly DecorationRule[]) => presetRules(effects, true).filter(preset =>
		!current.some(rule => rule.id === preset.id ||
			(!rule.dateRange && rule.effect === preset.effect && sameDecorationSchedule(rule.schedule, preset.schedule))));
	const columns: NonNullable<TableProps<RuleRow>['columns']> = [
		{ title: t('decoration.effect'), key: 'effect', width: 164, render: (_, row) => row.name },
		{
			title: t('decoration.schedule'), key: 'schedule', render: (_, { preset, schedule, range }) => (
				<MetaStack primary={<TableText>{preset || schedule}</TableText>}
					secondary={<InlineMeta items={[preset && preset !== schedule && schedule, range]} />} />
			)
		},
		{
			title: t('decoration.enabled'), key: 'enabled', width: 88, render: (_, { rule, index }) => (
				<Switch checked={rule.enabled} aria-label={t('decoration.enableRule', { position: index + 1 })}
					onChange={(enabled) => {
						if (status) statusSelect.current?.focus();
						updateDecorationRules((current) => current.map((item) => item.id === rule.id ? { ...item, enabled } : item));
					}} />
			)
		},
		{
			title: t('admin.actions'), key: 'actions', width: 156, render: (_, row) => (
				<div className="control-group">
					<Button type="link" size="small" aria-label={t('decoration.editRule', { position: row.index + 1 })}
						onClick={event => setEditor({ open: true, trigger: event.currentTarget, rule: row.rule })}>{t('posts.edit')}</Button>
					<Button type="link" size="small" danger aria-label={t('decoration.deleteRule', { position: row.index + 1 })}
						onClick={() => void deleteRule(row)}>{t('common.delete')}</Button>
				</div>
			)
		}
	];
	if (canReorder) columns.unshift({
		title: <span className="sr-only">{t('decoration.reorder')}</span>, key: 'reorder', className: 'decoration-row-reorder',
		width: 48, align: 'center', fixed: 'start',
		render: (_, { name, index }) => <ReorderHandle reorder={reorder} name={name} index={index} total={rules.length} />
	});

	const clearFilters = () => {
		setSearch('');
		setStatus(undefined);
		setEffect(undefined);
		setKind(undefined);
		searchInput.current?.focus();
	};
	const filters = (
		<>
			<div className="control-group decoration-rule-filters" role="group" aria-label={t('decoration.filters')}>
				<Input ref={searchInput} className="decoration-rule-search" aria-label={t('decoration.search')}
					placeholder={t('decoration.search')} value={search} allowClear onChange={event => setSearch(event.target.value)} />
				<Select ref={statusSelect} className="decoration-rule-filter" aria-label={t('admin.status')}
					placeholder={t('decoration.allStatuses')} allowClear virtual={false} value={status} onChange={setStatus}
					options={[
						{ value: 'enabled', label: t('decoration.enabled') },
						{ value: 'disabled', label: t('admin.status.disabled') }
					]} />
				<Select className="decoration-rule-filter" aria-label={t('decoration.effect')}
					placeholder={t('decoration.allEffects')} allowClear virtual={false} value={effect} onChange={setEffect}
					options={[...effectOptions].map(([value, label]) => ({ value, label }))
						.sort((left, right) => left.label.localeCompare(right.label, locale))} />
				<Select className="decoration-rule-filter" aria-label={t('decoration.scheduleType')}
					placeholder={t('decoration.allSchedules')} allowClear virtual={false} value={kind} onChange={setKind}
					options={[
						...scheduleKinds.map(value => ({ value, label: t(`decoration.schedule.${value}`) })),
						...calendarFrequencies.map(value => ({ value, label: t(`calendar.repeat.${value}`) }))
					]} />
			</div>
			<div className={filtering ? 'control-group decoration-filter-results' : 'sr-only'}>
				<span className="subtle" role="status">{filtering && t('decoration.filteredCount', { count: visibleRows.length, total: rows.length })}</span>
				{filtering && <>
					{rules.length > 1 && <span className="subtle">{t('decoration.filteredReorder')}</span>}
					<Button type="link" size="small" onClick={clearFilters}>{t('common.clearFilters')}</Button>
				</>}
			</div>
		</>
	);

	return (
		<div className="decoration-schedule-layout">
			<DecorationCalendar effects={effects} rules={scheduleEnabled ? rules : []} mountDecorationCalendar={mountDecorationCalendar} />
			<TablePanel className="decoration-schedule-panel" title={t('decoration.title')} contentRef={reorder.listRef}
				tags={<span className="subtle">{t('decoration.ruleCount', { count: rules.length })}</span>}
				actions={<div className="control-group">
					<div className="control-group decoration-switch-control">
						<span>{t('decoration.scheduleSwitch')}</span>
						<Switch checked={scheduleEnabled} aria-label={t('decoration.scheduleSwitch')}
							onChange={enabled => updateDecorationDisplay({ scheduleEnabled: enabled })} />
					</div>
					<Button aria-expanded={expanded} aria-controls={scheduleId}
						onClick={() => setExpanded(value => !value)}>{t(expanded ? 'decoration.hideRules' : 'decoration.showRules')}</Button>
					<Button disabled={missingPresets(rules).length === 0} onClick={(event) => {
						captureEdit(event.nativeEvent);
						updateDecorationRules(current => [...current, ...missingPresets(current)]);
					}}>{t('decoration.importPresets')}</Button>
					<Button onClick={() => void resetSchedule()}>{t('decoration.reset')}</Button>
					<Button ref={addButton} icon={<Icon name="plus" size={16} />}
					onClick={event => setEditor({ open: true, trigger: event.currentTarget })}>{t('decoration.add')}</Button></div>}>
				{expanded ? <>
					{canReorder && <ReorderFeedback reorder={reorder} />}
					<DataTable id={scheduleId} title={() => filters} tableRef={tableRef} className="decoration-rules"
						dataSource={visibleRows} columns={columns} rowKey={({ rule }) => rule.id} pagination={false}
						scroll={{ x: 760 }} scrollLabel={t('decoration.title')}
						onRow={canReorder ? () => ({ className: 'reorder-item' }) : undefined}
						locale={{ emptyText: t(filtering ? 'decoration.noMatches' : 'decoration.empty') }} />
				</> : <div id={scheduleId} hidden />}
				{editor && <DecorationRuleForm effects={effects} open={editor.open} rule={editor.rule}
					onClose={() => setEditor({ ...editor, open: false })} onRemove={() => {
						if (!editor.trigger.isConnected) searchInput.current?.focus();
						setEditor(current => current === editor ? undefined : current);
					}}
					onSave={(draft) => {
						const editedId = editor.rule?.id;
						if (editedId) {
							updateDecorationRules((current) => current.map((rule) => rule.id === editedId ? { ...rule, ...draft } : rule));
						} else {
							captureEdit();
							const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
								byte.toString(16).padStart(2, '0')).join('');
							updateDecorationRules((current) => [...current, { ...draft, id, enabled: true }]);
							setExpanded(true);
						}
						setEditor({ ...editor, open: false });
					}} />}
			</TablePanel>
		</div>
	);
}
