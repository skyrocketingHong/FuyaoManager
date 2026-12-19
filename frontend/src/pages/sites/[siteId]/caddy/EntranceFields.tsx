import { Checkbox, Form, Input, Select } from 'antd';
import { useId } from 'react';
import type { components } from '../../../../lib/api/schema';
import { t } from '../../../../lib/i18n';

type Entrance = components['schemas']['CaddyEntrance'];
type Options = components['schemas']['CaddyEntranceOptions'];

export default function EntranceFields({
	kind,
	options,
	value,
	disabled,
	onChange
}: {
	kind: string;
	options: Options;
	value?: Entrance;
	disabled: boolean;
	onChange: (value: Entrance) => void;
}) {
	const id = useId();
	const entrance: Entrance = value ?? {
		enabled: true,
		hosts: [],
		listener: options.listeners[0]?.id ?? '',
		...(kind === 'redirect' ? { redirectStatus: 302 as const } : {})
	};
	const change = (fields: Partial<Entrance>) => onChange({ ...entrance, ...fields });
	return (
		<>
			<Form.Item>
				<Checkbox
					checked={entrance.enabled}
					disabled={disabled}
					onChange={(e) => change({ enabled: e.target.checked })}
				>
					{t('caddy.enableEntrance')}
				</Checkbox>
			</Form.Item>
			<Form.Item
				label={t('caddy.entranceHosts')}
				htmlFor={id + '-hosts'}
				tooltip={<>{t('caddy.entranceScope')}<br />{options.domains.join(', ')}</>}
			>
				<Select
					id={id + '-hosts'}
					mode="tags"
					allowClear
					disabled={disabled}
					tokenSeparators={[',', ' ']}
					value={entrance.hosts}
					maxCount={16}
					options={options.domains
						.filter((host) => !host.startsWith('*.'))
						.map((host) => ({ value: host }))}
					onChange={(hosts: string[]) =>
						change({
							hosts: [...new Set(hosts.map((host) => host.toLowerCase().trim()).filter(Boolean))]
						})
					}
				/>
			</Form.Item>
			<Form.Item label={t('caddy.listen')} htmlFor={id + '-listener'}>
				<Select
					id={id + '-listener'}
					disabled={disabled}
					value={entrance.listener || undefined}
					options={options.listeners.map((l) => ({
						value: l.id,
						label:
							l.protocol.toUpperCase() +
							' ' +
							(l.ip.includes(':') ? '[' + l.ip + ']' : l.ip) +
							':' +
							l.port
					}))}
					onChange={(listener: string) => change({ listener })}
				/>
			</Form.Item>
			{kind === 'redirect' && (
				<>
					<Form.Item label={t('caddy.target')} htmlFor={id + '-redirect'}>
						<Input
							id={id + '-redirect'}
							disabled={disabled}
							maxLength={2048}
							type="url"
							value={entrance.redirectUrl ?? ''}
							onChange={(e) => change({ redirectUrl: e.target.value })}
						/>
					</Form.Item>
					<Form.Item label="HTTP" htmlFor={id + '-code'}>
						<Select
							id={id + '-code'}
							disabled={disabled}
							value={entrance.redirectStatus}
							options={[301, 302, 307, 308].map((code) => ({ value: code, label: code }))}
							onChange={(redirectStatus) => change({ redirectStatus })}
						/>
					</Form.Item>
					<Form.Item>
						<Checkbox
							checked={entrance.keepUri ?? false}
							disabled={disabled}
							onChange={(e) => change({ keepUri: e.target.checked })}
						>
							{t('caddy.keepUri')}
						</Checkbox>
					</Form.Item>
				</>
			)}
			{kind === 'reverse_proxy' && (
				<Form.Item label={t('caddy.upstream')} htmlFor={id + '-upstream'}>
					<Select
						id={id + '-upstream'}
						disabled={disabled}
						value={entrance.upstream}
						options={options.upstreams.map((value) => ({ value }))}
						onChange={(upstream: string) => change({ upstream })}
					/>
				</Form.Item>
			)}
		</>
	);
}
