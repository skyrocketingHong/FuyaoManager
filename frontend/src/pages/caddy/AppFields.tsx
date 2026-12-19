import { Input, InputNumber, Select } from 'antd';
import { t } from '../../lib/i18n';

type Rule = {
	type?: string;
	properties?: Record<string, Rule>;
	description?: string;
	title?: string;
	minimum?: number;
	maximum?: number;
	enum?: (number | string)[];
	items?: Rule;
};
type ObjectValue = Record<string, unknown>;

export function editableObject(text: string) {
	try {
		const parsed = JSON.parse(text, (_, value) => {
			// Never round an integer by switching from native JSON to a form.
			if (typeof value === 'number' && !Number.isSafeInteger(value) && Number.isInteger(value))
				throw Error();
			return value;
		});
		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
			return parsed as ObjectValue;
	} catch {
		/* Keep invalid or high precision source editable in the JSON view. */
	}
}

export function AppFields({
	schema,
	values,
	baseline,
	disabled,
	onChange,
	prefix = ''
}: {
	schema: Rule;
	values: ObjectValue;
	baseline: ObjectValue;
	disabled: boolean;
	onChange: (values: ObjectValue) => void;
	prefix?: string;
}) {
	return Object.entries(schema.properties ?? {}).map(([name, field]) => {
		const path = prefix ? prefix + '.' + name : name;
		const value = Object.hasOwn(values, name) ? values[name] : undefined;
		const effective = Object.hasOwn(baseline, name) ? baseline[name] : undefined;
		const placeholder = effective === undefined ? t('apps.inherit') : String(effective);
		function update(next: unknown) {
			const copy = { ...values, [name]: next };
			if (next == null || next === '' || (Array.isArray(next) && !next.length)) delete copy[name];
			onChange(copy);
		}
		if (field.type === 'object') {
			return (
				<AppFields
					key={name}
					schema={field}
					values={(value ?? {}) as ObjectValue}
					baseline={(effective ?? {}) as ObjectValue}
					prefix={path}
					disabled={disabled}
					onChange={(child) => update(Object.keys(child).length ? child : undefined)}
				/>
			);
		}
		const control = { 'aria-label': path, placeholder, disabled };
		const choices = field.enum ?? field.items?.enum;
		return (
			<div key={path} className="caddy-setting">
				<div>
					{field.title && <strong>{field.title}</strong>}
					<code>{path}</code>
					{field.description && <span className="subtle">{field.description}</span>}
				</div>
				{field.type === 'boolean' ? (
					<Select
						{...control}
						allowClear
						value={value == null ? undefined : String(value)}
						options={[
							{ value: 'true', label: t('apps.on') },
							{ value: 'false', label: t('apps.off') }
						]}
						onChange={(v) => update(v == null ? undefined : v === 'true')}
					/>
				) : choices || (field.type === 'array' && field.items?.type === 'string') ? (
					<Select
						{...control}
						allowClear
						mode={field.type === 'array' ? (choices ? 'multiple' : 'tags') : undefined}
						options={choices?.map((option) => ({ value: option, label: String(option) }))}
						value={value as string | number | string[] | undefined}
						onChange={update}
					/>
				) : field.type === 'integer' || field.type === 'number' ? (
					<InputNumber
						{...control}
						min={field.minimum}
						max={field.maximum}
						value={value as number | undefined}
						precision={field.type === 'integer' ? 0 : undefined}
						onChange={update}
					/>
				) : field.type === 'string' ? (
					<Input
						{...control}
						allowClear
						value={String(value ?? '')}
						onChange={(event) => update(event.target.value)}
					/>
				) : (
					<span className="subtle">{t('apps.editJSON')}</span>
				)}
			</div>
		);
	});
}
