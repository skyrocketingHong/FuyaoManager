import {
	useEffect,
	useId,
	useMemo,
	useState,
	useSyncExternalStore,
	type KeyboardEvent
} from 'react';
import { Button, Form, Input, Select, Tooltip } from 'antd';
import Icon from '../../components/icons/Icon';
import { Panel } from 'manager-ui/cards';
import { i18nSnapshot, subscribeI18n, t } from '../../lib/i18n/index';
import {
	displayTimezone,
	formatTime,
	setTimePreferences,
	subscribeTime,
	timeSnapshot,
	timezones
} from '../../lib/time/index';

const exampleDate = '2026-09-08';
const exampleDateTime = '2026-09-08T13:45:00Z';

export default function DateTimeSettings() {
	const preferences = useSyncExternalStore(subscribeTime, timeSnapshot);
	const { locale } = useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const [dateFormat, setDateFormat] = useState(preferences.dateFormat);
	const [dateTimeFormat, setDateTimeFormat] = useState(preferences.dateTimeFormat);
	const formId = useId();
	const formatHelpId = `${formId}-format-help`;
	const zones = useMemo(
		() => [
			{ value: 'system', label: `${t('datetime.system')} (${displayTimezone('system')})` },
			...timezones().map((value) => ({ value, label: value }))
		],
		[locale]
	);
	useEffect(() => {
		setDateFormat(preferences.dateFormat);
		setDateTimeFormat(preferences.dateTimeFormat);
	}, [preferences.dateFormat, preferences.dateTimeFormat]);
	function commit() {
		setTimePreferences({ dateFormat, dateTimeFormat });
	}
	function commitOnEnter(event: KeyboardEvent<HTMLInputElement>) {
		if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
		event.preventDefault();
		commit();
	}
	return (
		<Panel flush={false} title={t('datetime.title')}>
			<Form layout="vertical" className="form-narrow" aria-label={t('datetime.title')}>
				<div className="form-grid">
					<Form.Item label={t('datetime.timezone')} htmlFor={`${formId}-timezone`}>
						<Select
							id={`${formId}-timezone`}
							value={preferences.timezone}
							showSearch={{ optionFilterProp: 'label' }}
							options={zones}
							onChange={(timezone) => setTimePreferences({ timezone })}
						/>
					</Form.Item>
					<Form.Item label={t('datetime.preset')} htmlFor={`${formId}-preset`}>
						<Select
							id={`${formId}-preset`}
							value={preferences.preset}
							options={[
								{ value: 'iso', label: 'ISO 8601' },
								{ value: 'readable', label: t('datetime.readable') },
								{ value: 'custom', label: t('datetime.custom') }
							]}
							onChange={(preset: 'iso' | 'readable' | 'custom') => {
								if (preset === 'iso')
									setTimePreferences({
										preset,
										dateFormat: 'YYYY-MM-DD',
										dateTimeFormat: 'YYYY-MM-DDTHH:mm:ssZ'
									});
								else if (preset === 'readable')
									setTimePreferences({
										preset,
										dateFormat: 'YYYY-MM-DD',
										dateTimeFormat: 'YYYY-MM-DD HH:mm:ss Z'
									});
								else setTimePreferences({ preset });
							}}
						/>
					</Form.Item>
				</div>
				{preferences.preset === 'custom' ? (
					<div className="form-grid">
						<Form.Item label={t('datetime.dateFormat')} htmlFor={`${formId}-date`}>
							<div className="appearance-format-control">
								<Input
									id={`${formId}-date`}
									aria-describedby={formatHelpId}
									value={dateFormat}
									maxLength={100}
									onChange={(event) => setDateFormat(event.target.value)}
									onBlur={commit}
									onPressEnter={commitOnEnter}
								/>
								<Tooltip title={t('datetime.formatHint')} trigger={['hover', 'focus', 'click']}>
									<Button
										type="text"
										icon={<Icon name="info" size={16} />}
										aria-label={t('datetime.formatHelp')}
									/>
								</Tooltip>
								<span id={formatHelpId} className="sr-only">
									{t('datetime.formatHint')}
								</span>
							</div>
						</Form.Item>
						<Form.Item label={t('datetime.dateTimeFormat')} htmlFor={`${formId}-date-time`}>
							<Input
								id={`${formId}-date-time`}
								aria-describedby={formatHelpId}
								value={dateTimeFormat}
								maxLength={100}
								onChange={(event) => setDateTimeFormat(event.target.value)}
								onBlur={commit}
								onPressEnter={commitOnEnter}
							/>
						</Form.Item>
					</div>
				) : null}
			</Form>
			<dl
				className="appearance-date-examples form-narrow form-grid"
				aria-live="polite"
				aria-atomic="true"
			>
				<div>
					<dt>{t('datetime.exampleDate')}</dt>
					<dd>
						<time dateTime={exampleDate} className="version-text">
							{formatTime(exampleDate)}
						</time>
					</dd>
				</div>
				<div>
					<dt>{t('datetime.exampleDateTime')}</dt>
					<dd>
						<time dateTime={exampleDateTime} className="version-text">
							{formatTime(exampleDateTime)}
						</time>
					</dd>
				</div>
			</dl>
		</Panel>
	);
}
