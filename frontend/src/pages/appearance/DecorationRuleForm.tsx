// Form and validation adapted from robot-platform/modules/frontend-appearance/ui/src/DecorationRuleForm.tsx.
import { useId, useState, type FormEvent } from 'react';
import { Input, Modal, Select } from 'antd';
import { CalendarIntervalEditor, calendarIntervalLabel, type CalendarI18n } from 'manager-ui/forms';
import { newCalendarInterval } from 'fuyao-decorations/calendar';
import { effectLabel, presetLabel, type DecorationEffect } from '../../lib/ui/decorationCatalog';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';
import { t } from '../../lib/i18n/index';
import { Temporal } from '../../lib/time/temporal';
import {
	decorationHolidays, decorationPeriods, decorationSolarTerms, normalizeDecorationDateRange, normalizeDecorationSchedule,
	sameDecorationSchedule, type DecorationRule, type DecorationSchedule
} from 'fuyao-decorations/schedule';
import { discardDraftOptions, useConfirmDialog } from '../../lib/ui/confirmation';

type Draft = Pick<DecorationRule, 'effect' | 'schedule' | 'dateRange'>;
type Mode = DecorationSchedule['mode'];
type Field = 'start' | 'end' | 'date-start' | 'date-end' | `interval-${string}`;
const modes: readonly Mode[] = ['always', 'calendar', 'holiday', 'solar-term', 'period', 'daily', 'custom'];
const ends = ['start', 'end'] as const;
const noDates = { start: '', end: '' };

function initialSchedule(mode: Mode): DecorationSchedule {
	switch (mode) {
		case 'calendar': return newCalendarInterval();
		case 'always': return { mode };
		case 'holiday': return { mode, holiday: 'new-year' };
		case 'solar-term': return { mode, term: 'lichun' };
		case 'period': return { mode, period: 'spring' };
		case 'daily':
		case 'custom': return { mode, ...noDates };
	}
}

export function decorationScheduleLabel(schedule: DecorationSchedule, calendarI18n?: CalendarI18n): string {
	switch (schedule.mode) {
		case 'calendar': return calendarIntervalLabel(schedule, calendarI18n);
		case 'always': return t('decoration.schedule.always');
		case 'holiday': return t(`decoration.holiday.${schedule.holiday}`);
		case 'solar-term': return t(`decoration.solarTerm.${schedule.term}`);
		case 'period': return t(`decoration.season.${schedule.period}`);
		case 'daily': return t(Temporal.PlainTime.compare(schedule.end, schedule.start) < 0
			? 'decoration.overnightHours' : 'decoration.hours', schedule);
		case 'custom': return t('decoration.range', {
			start: schedule.start.replace('T', ' '), end: schedule.end.replace('T', ' ')
		});
	}
}

export function DecorationRuleForm({ open, rule, effects, onClose, onRemove, onSave }: {
	effects: readonly DecorationEffect[];
	open: boolean;
	rule?: DecorationRule;
	onClose: () => void;
	onRemove: () => void;
	onSave: (draft: Draft) => void;
}) {
	const id = useId();
	const confirm = useConfirmDialog();
	const original = rule?.schedule ?? { mode: 'always' };
	const initialEffect = rule?.effect ?? effects.find(item => item.id === 'snowfall')?.id ?? effects[0].id;
	const [effect, setEffect] = useState(initialEffect);
	const [schedule, setSchedule] = useState<DecorationSchedule>(original);
	const [dates, setDates] = useState(rule?.dateRange ?? noDates);
	const [error, setError] = useState<{ field: Field; message: string }>();
	const dirty = effect !== initialEffect || !sameDecorationSchedule(schedule, original) ||
		(dates.start !== (rule?.dateRange?.start ?? '') || dates.end !== (rule?.dateRange?.end ?? ''));
	useUnsavedGuard(open && dirty);
	const close = async () => {
		if (!dirty || await confirm(discardDraftOptions())) onClose();
	};
	const fieldId = (field: string) => `${id}-${field}`;
	const fieldState = (field: Field) => ({
		status: error?.field === field ? 'error' as const : undefined,
		'aria-invalid': error?.field === field || undefined,
		'aria-describedby': error?.field === field ? fieldId('error') : undefined
	});
	const changeSchedule = (value: DecorationSchedule) => { setSchedule(value); setError(undefined); };
	const timeFields = schedule.mode === 'daily' || schedule.mode === 'custom' ? schedule : null;
	const effectOptions: { value: string; label: string; disabled?: boolean }[] = effects.map(item => ({ value: item.id, label: effectLabel(item) }));
	if (rule && !effectOptions.some(({ value }) => value === rule.effect)) {
		effectOptions.push({ value: rule.effect, label: t('decoration.unavailableEffect', { effect: rule.effect }), disabled: true });
	}

	const presets = effects.find(item => item.id === effect)?.presets ?? [];
	const preset = presets.find(item => sameDecorationSchedule(item.schedule, schedule));
	const hasDateRange = schedule.mode !== 'custom' && schedule.mode !== 'calendar';
	const save = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const fail = (field: Field, message: string) => {
			setError({ field, message });
			event.currentTarget.ownerDocument.getElementById(fieldId(field))?.focus();
		};
		const validSchedule = normalizeDecorationSchedule(schedule);
		if (!validSchedule) {
			if (schedule.mode === 'calendar') {
				const invalid = event.currentTarget.querySelector<HTMLInputElement>('.calendar-interval-fields input:invalid');
				if (invalid) fail(invalid.id.slice(id.length + 1) as Field, t('calendar.invalidInterval'));
				else if (schedule.days === 1 && schedule.endTime && schedule.endTime <= (schedule.startTime ?? '00:00')) {
					fail('interval-end-time', t('calendar.invalidHours'));
				} else {
					fail('interval-anchor', t('calendar.invalidInterval'));
				}
				return;
			}
			fail(timeFields?.start ? 'end' : 'start', t(!timeFields?.start || !timeFields.end ? 'decoration.bothTimes' :
				schedule.mode === 'daily' ? 'decoration.distinctTimes' : 'decoration.orderedTimes'));
			return;
		}
		const dateRange = hasDateRange ? normalizeDecorationDateRange(dates) : undefined;
		if (hasDateRange && (dates.start || dates.end) && !dateRange) {
			fail(dates.start ? 'date-end' : 'date-start', t(!dates.start || !dates.end ? 'decoration.bothDates' : 'decoration.orderedDates'));
			return;
		}
		onSave({ effect, schedule: validSchedule, dateRange });
	};

	return (
		<Modal open={open} title={t(rule ? 'decoration.edit' : 'decoration.add')}
			okText={t('common.save')} okButtonProps={{ htmlType: 'submit', form: id }}
			onCancel={() => void close()} afterClose={onRemove}>
			<form id={id} className="decoration-rule-form" onSubmit={save} noValidate>
				<div className="decoration-rule-field">
					<label htmlFor={fieldId('effect')}>{t('decoration.effect')}</label>
					<Select id={fieldId('effect')} value={effect} options={effectOptions} virtual={false} onChange={setEffect} />
				</div>
				<div className="decoration-rule-field">
					<label htmlFor={fieldId('mode')}>{t('decoration.schedule')}</label>
					<Select<string> id={fieldId('mode')} value={preset ? `preset:${preset.id}` : schedule.mode} virtual={false}
						options={[
							...(presets.length ? [{ label: t('decoration.effectPresets'),
								options: presets.map(item => ({ value: `preset:${item.id}`, label: presetLabel(item) })) }] : []),
							{ label: t('decoration.generalRules'),
								options: modes.map(value => ({ value, label: t(`decoration.schedule.${value}`) })) }
						]}
						onChange={value => {
							const selected = presets.find(item => `preset:${item.id}` === value);
							const mode = modes.find(item => item === value);
							if (selected) changeSchedule(selected.schedule);
							else if (mode) {
								const restore = mode === original.mode && !presets.some(item => sameDecorationSchedule(item.schedule, original));
								changeSchedule(restore ? original : initialSchedule(mode));
							}
						}} />
				</div>
				<span className="subtle">{t('decoration.localClock')}</span>
				{schedule.mode === 'calendar' && <CalendarIntervalEditor id={fieldId('interval')} value={schedule}
					error={error && { input: fieldId(error.field), description: fieldId('error') }} onChange={changeSchedule} />}
				{schedule.mode === 'holiday' && <div className="decoration-rule-field">
					<label htmlFor={fieldId('holiday')}>{t('decoration.holiday')}</label>
					<Select id={fieldId('holiday')} value={schedule.holiday} virtual={false}
						options={decorationHolidays.map(({ id: value }) => ({ value, label: t(`decoration.holiday.${value}`) }))}
						onChange={(holiday) => changeSchedule({ mode: 'holiday', holiday })} />
				</div>}
				{schedule.mode === 'solar-term' && <div className="decoration-rule-field">
					<label htmlFor={fieldId('term')}>{t('decoration.solarTerm')}</label>
					<Select id={fieldId('term')} value={schedule.term} virtual={false}
						options={decorationSolarTerms.map(({ id: value }) => ({ value, label: t(`decoration.solarTerm.${value}`) }))}
						onChange={term => changeSchedule({ mode: 'solar-term', term })} />
				</div>}
				{schedule.mode === 'period' && <div className="decoration-rule-field">
					<label htmlFor={fieldId('period')}>{t('decoration.season')}</label>
					<Select id={fieldId('period')} value={schedule.period} virtual={false}
						options={decorationPeriods.map(({ id: value }) => ({ value, label: t(`decoration.season.${value}`) }))}
						onChange={(period) => changeSchedule({ mode: 'period', period })} />
				</div>}
				{timeFields && <div className="decoration-rule-fields">
					{ends.map((field) => <label htmlFor={fieldId(field)} key={field}>
						{t(`decoration.time.${field}`)}
						<Input id={fieldId(field)} type={timeFields.mode === 'daily' ? 'time' : 'datetime-local'} required
							value={timeFields[field]} {...fieldState(field)}
							onChange={(event) => changeSchedule({ ...timeFields, [field]: event.target.value })} />
					</label>)}
					{timeFields.mode === 'daily' && <span className="subtle">{t('decoration.overnightHint')}</span>}
				</div>}
				{hasDateRange && <fieldset className="decoration-rule-fields">
					<legend>{t('decoration.dateRange')}</legend>
					{ends.map((field) => <label htmlFor={fieldId(`date-${field}`)} key={field}>
						{t(`decoration.date.${field}`)}
						<Input id={fieldId(`date-${field}`)} type="date" value={dates[field]} {...fieldState(`date-${field}`)}
							onChange={(event) => { setDates({ ...dates, [field]: event.target.value }); setError(undefined); }} />
					</label>)}
				</fieldset>}
				{error && <p id={fieldId('error')} className="decoration-rule-error" role="alert">{error.message}</p>}
			</form>
		</Modal>
	);
}
