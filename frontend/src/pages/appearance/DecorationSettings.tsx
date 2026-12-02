// Schedule table adapted from robot-platform/modules/frontend-appearance/ui/src/DecorationSettings.tsx.
import { useRef, useState, useSyncExternalStore } from 'react';
import { Button, Switch, Tooltip, type TableProps } from 'antd';
import { decorationEffects, holidayRules, type DecorationEffect } from '../../lib/ui/decorationCatalog';
import DataTable from '../../components/DataTable';
import Icon from '../../components/icons/Icon';
import { TablePanel } from '../../components/Panel';
import { ReorderFeedback, ReorderHandle } from '../../components/ReorderHandle';
import { t } from '../../lib/i18n/index';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import { decorationSnapshot, subscribeDecoration, updateDecorationRules } from '../../lib/ui/decorationPreferences';
import { sameDecorationSchedule, type DecorationRule } from '../../lib/ui/decorationSchedule';
import { useReorder } from '../../lib/ui/useReorder';
import { DecorationRuleForm, decorationScheduleLabel } from './DecorationRuleForm';
import './decoration-settings.css';

export default function DecorationSettings({ effects = decorationEffects }: { effects?: readonly DecorationEffect[] }) {
	if (effects.length === 0) return null;
	return <DecorationScheduleTable effects={effects} />;
}

function DecorationScheduleTable({ effects }: { effects: readonly DecorationEffect[] }) {
	const rules = useSyncExternalStore(subscribeDecoration, decorationSnapshot);
	const [editor, setEditor] = useState<{ open: boolean; rule?: DecorationRule }>();
	const addButton = useRef<HTMLButtonElement>(null);
	const confirm = useConfirmDialog();
	const reorder = useReorder(rules.length > 1, (from, to) => {
		const rule = rules[from];
		updateDecorationRules((current) => {
			if (current !== rules || !rule) return current;
			const ordered = [...current];
			ordered.splice(from, 1);
			ordered.splice(to, 0, rule);
			return ordered;
		});
	});
	const labelFor = (rule: DecorationRule) => {
		const effect = effects.find(({ id }) => id === rule.effect);
		return effect ? t(effect.label) : t('decoration.unavailableEffect', { effect: rule.effect });
	};
	const deleteRule = async (rule: DecorationRule, index: number) => {
		const accepted = await confirm({
			title: t('decoration.deleteTitle', { position: index + 1 }),
			content: t('decoration.deleteBody', { effect: labelFor(rule) }),
			okText: t('common.delete'),
			okButtonProps: { danger: true }
		});
		if (accepted) {
			addButton.current?.focus({ preventScroll: true });
			updateDecorationRules((current) => current.filter(({ id }) => id !== rule.id));
		}
	};
	const missingHolidays = (current: readonly DecorationRule[]) => holidayRules.filter(preset =>
		effects.some(effect => effect.id === preset.effect) && !current.some(rule => rule.id === preset.id ||
			(rule.effect === preset.effect && sameDecorationSchedule(rule.schedule, preset.schedule))));
	const columns: TableProps<DecorationRule>['columns'] = [
		{
			title: <span className="sr-only">{t('decoration.reorder')}</span>, key: 'reorder', fixed: 'start', width: 48,
			align: 'center', render: (_, rule, index) => rules.length > 1 && (
				<ReorderHandle reorder={reorder} name={labelFor(rule)} index={index} total={rules.length} />
			)
		},
		{
			title: <span className="control-group">{t('decoration.priority')}
				<Tooltip title={t('decoration.layerHint')} trigger={['hover', 'focus', 'click']}>
					<Button type="text" size="small" icon={<Icon name="info" size={14} />} aria-label={t('decoration.layerHint')} />
				</Tooltip>
			</span>, key: 'priority', render: (_, _rule, index) => index + 1
		},
		{ title: t('decoration.effect'), key: 'effect', render: (_, rule) => labelFor(rule) },
		{
			title: t('decoration.schedule'), key: 'schedule', render: (_, rule) => {
				const effect = effects.find(item => item.id === rule.effect);
				const preset = effect?.presets.find(item => sameDecorationSchedule(item.schedule, rule.schedule));
				return <>{preset && <strong>{t(preset.label)} · </strong>}{decorationScheduleLabel(rule.schedule)}
					{rule.dateRange && <span className="subtle"> · {t('decoration.range', rule.dateRange)}</span>}</>;
			}
		},
		{
			title: t('decoration.enabled'), key: 'enabled', width: 88, render: (_, rule, index) => (
				<Switch checked={rule.enabled} aria-label={t('decoration.enableRule', { position: index + 1 })}
					onChange={(enabled) => updateDecorationRules((current) => current.map((item) =>
						item.id === rule.id ? { ...item, enabled } : item))} />
			)
		},
		{
			title: t('admin.actions'), key: 'actions', render: (_, rule, index) => (
				<div className="control-group">
					<Button type="link" size="small" aria-label={t('decoration.editRule', { position: index + 1 })}
						onClick={() => setEditor({ open: true, rule })}>{t('posts.edit')}</Button>
					<Button type="link" size="small" danger aria-label={t('decoration.deleteRule', { position: index + 1 })}
						onClick={() => void deleteRule(rule, index)}>{t('common.delete')}</Button>
				</div>
			)
		}
	];

	return (
		<TablePanel title={t('decoration.title')} contentRef={reorder.listRef}
			actions={<div className="control-group">
				{missingHolidays(rules).length > 0 && <Button onClick={() => updateDecorationRules(current =>
					[...current, ...missingHolidays(current)])}>{t('decoration.addHolidays')}</Button>}
				<Button ref={addButton} icon={<Icon name="plus" size={16} />}
				onClick={() => setEditor({ open: true })}>{t('decoration.add')}</Button></div>}>
			<ReorderFeedback reorder={reorder} />
			<DataTable className="decoration-rules" dataSource={rules} columns={columns} rowKey="id" pagination={false}
				scroll={{ x: 'max-content' }} scrollLabel={t('decoration.title')}
				onRow={() => ({ className: 'reorder-item' })} locale={{ emptyText: t('decoration.empty') }} />
			{editor && <DecorationRuleForm effects={effects} open={editor.open} rule={editor.rule}
				onClose={() => setEditor({ ...editor, open: false })} onRemove={() => setEditor(undefined)}
				onSave={(draft) => {
					const editedId = editor.rule?.id;
					if (editedId) {
						updateDecorationRules((current) => current.map((rule) => rule.id === editedId ? { ...rule, ...draft } : rule));
					} else {
						const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
							byte.toString(16).padStart(2, '0')).join('');
						updateDecorationRules((current) => [...current, { ...draft, id, enabled: true }]);
					}
					setEditor({ ...editor, open: false });
				}} />}
		</TablePanel>
	);
}
