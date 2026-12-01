// Form and validation adapted from robot-platform/modules/frontend-appearance/ui/src/DecorationRuleForm.tsx.
import { useId, useState, type FormEvent } from 'react';
import { Input, Modal, Select } from 'antd';
import { decorationEffects } from '../../components/decoration/PlatformDecoration';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';
import { t } from '../../lib/i18n/index';
import { Temporal } from '../../lib/time/temporal';
import {
	decorationHolidays, decorationSeasons, normalizeDecorationDateRange, normalizeDecorationSchedule,
	type DecorationRule, type DecorationSchedule
} from '../../lib/ui/decorationSchedule';
import { discardDraftOptions, useConfirmDialog } from '../../lib/ui/confirmation';

type Draft = Pick<DecorationRule, 'effect' | 'schedule' | 'dateRange'>;
type Mode = DecorationSchedule['mode'];
type Field = 'start' | 'end' | 'date-start' | 'date-end';
const modes: readonly Mode[] = ['always', 'holiday', 'period', 'daily', 'custom'];
const ends = ['start', 'end'] as const;
const noDates = { start: '', end: '' };

function initialSchedule(mode: Mode): DecorationSchedule {
	switch (mode) {
		case 'always': return { mode };
		case 'holiday': return { mode, holiday: 'new-year' };
		case 'period': return { mode, period: 'spring' };
		case 'daily':
		case 'custom': return { mode, ...noDates };
	}
}

export function decorationScheduleLabel(schedule: DecorationSchedule): string {
	switch (schedule.mode) {
		case 'always': return t('decoration.schedule.always');
		case 'holiday': return t(`decoration.holiday.${schedule.holiday}`);
		case 'period': return t(`decoration.season.${schedule.period}`);
		case 'daily': return t(Temporal.PlainTime.compare(schedule.end, schedule.start) < 0
			? 'decoration.overnightHours' : 'decoration.hours', schedule);
		case 'custom': return t('decoration.range', {
			start: schedule.start.replace('T', ' '), end: schedule.end.replace('T', ' ')
		});
	}
}

export function DecorationRuleForm({ open, rule, onClose, onRemove, onSave }: {
	open: boolean;
	rule?: DecorationRule;
	onClose: () => void;
	onRemove: () => void;
	onSave: (draft: Draft) => void;
}) {
	const id = useId();
	const confirm = useConfirmDialog();
	const original = rule?.schedule ?? { mode: 'always' };
	const initialEffect = rule?.effect ?? decorationEffects[0].id;
	const [effect, setEffect] = useState(initialEffect);
	const [schedule, setSchedule] = useState<DecorationSchedule>(original);
	const [dates, setDates] = useState(rule?.dateRange ?? noDates);
	const [error, setError] = useState<{ field: Field; message: string }>();
	const dirty = effect !== initialEffect || JSON.stringify(schedule) !== JSON.stringify(original) ||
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
	const effects: { value: string; label: string; disabled?: boolean }[] = decorationEffects.map(({ id, label }) => ({ value: id, label: t(label) }));
	if (rule && !effects.some(({ value }) => value === rule.effect)) {
		effects.push({ value: rule.effect, label: t('decoration.unavailableEffect', { effect: rule.effect }), disabled: true });
	}

	const save = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const fail = (field: Field, message: string) => {
			setError({ field, message });
			event.currentTarget.ownerDocument.getElementById(fieldId(field))?.focus();
		};
		const validSchedule = normalizeDecorationSchedule(schedule);
		if (!validSchedule) {
			fail(timeFields?.start ? 'end' : 'start', t(!timeFields?.start || !timeFields.end ? 'decoration.bothTimes' :
				schedule.mode === 'daily' ? 'decoration.distinctTimes' : 'decoration.orderedTimes'));
			return;
		}
		const dateRange = schedule.mode === 'custom' ? undefined : normalizeDecorationDateRange(dates);
		if (schedule.mode !== 'custom' && (dates.start || dates.end) && !dateRange) {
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
					<Select id={fieldId('effect')} value={effect} options={effects} virtual={false} onChange={setEffect} />
				</div>
				<div className="decoration-rule-field">
					<label htmlFor={fieldId('mode')}>{t('decoration.schedule')}</label>
					<Select<Mode> id={fieldId('mode')} value={schedule.mode} virtual={false}
						options={modes.map((value) => ({ value, label: t(`decoration.schedule.${value}`) }))}
						onChange={(mode) => changeSchedule(mode === original.mode ? original : initialSchedule(mode))} />
				</div>
				<span className="subtle">{t('decoration.localClock')}</span>
				{schedule.mode === 'holiday' && <div className="decoration-rule-field">
					<label htmlFor={fieldId('holiday')}>{t('decoration.holiday')}</label>
					<Select id={fieldId('holiday')} value={schedule.holiday} virtual={false}
						options={decorationHolidays.map(({ id: value }) => ({ value, label: t(`decoration.holiday.${value}`) }))}
						onChange={(holiday) => changeSchedule({ mode: 'holiday', holiday })} />
				</div>}
				{schedule.mode === 'period' && <div className="decoration-rule-field">
					<label htmlFor={fieldId('period')}>{t('decoration.season')}</label>
					<Select id={fieldId('period')} value={schedule.period} virtual={false}
						options={decorationSeasons.map(({ id: value }) => ({ value, label: t(`decoration.season.${value}`) }))}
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
				{schedule.mode !== 'custom' && <fieldset className="decoration-rule-fields">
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
