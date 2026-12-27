/** Site-scoped Glasswork settings. The advanced JSON text remains the only draft. */
import { useState } from 'react';
import { Alert, Button, Collapse, InputNumber, Segmented, Select, Slider, Switch } from 'antd';
import { t } from '../../../../lib/i18n';
import {
	inks,
	isRecord,
	type materialRanges,
	presetConfig,
	presets,
	ranges,
	resolveGlass,
	switchPreset,
	type GlassConfig,
	type Preset
} from '../../../../lib/themes/glass/glassConfig';
import GlassPreview from './GlassPreview';
import './glass-editor.css';

type Props = {
	text: string;
	baseline: string;
	disabled: boolean;
	onChange: (text: string) => void;
};
type Numeric = keyof typeof ranges;
type Group = Exclude<keyof GlassConfig, 'preset'>;
function parse(text: string) {
	try {
		const doc: unknown = JSON.parse(text || '{}');
		if (isRecord(doc)) return { doc, glass: resolveGlass(doc.glass) };
	} catch {
		/* Keep incomplete JSON editable. */
	}
}

export default function GlassEditor({ text, baseline, disabled, onChange }: Props) {
	const [mode, setMode] = useState<'light' | 'dark'>('light');
	const [compare, setCompare] = useState(false);
	const draft = parse(text);
	if (!draft) return <Alert type="warning" showIcon title={t('glass.invalid')} />;
	const { glass, doc } = draft;
	const defaults = presetConfig(glass.preset);
	const update = (value: GlassConfig | undefined) => {
		if (disabled) return;
		setCompare(false);
		onChange(JSON.stringify({ ...doc, glass: value }, null, 2));
	};
	function field(group: Group, key: string, value: unknown) {
		update({ ...glass, [group]: { ...glass[group], [key]: value } });
	}
	function number(group: Group, key: Numeric, locked = false) {
		const value = Number(Reflect.get(glass[group], key));
		const initial = Number(Reflect.get(defaults[group], key));
		const [min, max, step] = ranges[key];
		const factor = [
			'opacity',
			'thin',
			'dense',
			'saturation',
			'brightness',
			'contrast',
			'rimLight',
			'bevel',
			'shadow',
			'density',
			'threshold'
		].includes(key)
			? 100
			: 1;
		const label = t(`glass.${key}`) + (factor === 100 ? ' (%)' : '');
		const set = (n: number | null) => {
			if (n !== null && Number.isFinite(n))
				field(group, key, Math.min(max, Math.max(min, n / factor)));
		};
		return (
			<div className="glass-setting" key={key}>
				<span>{label}</span>
				<Slider
					aria-label={label}
					min={min * factor}
					max={max * factor}
					step={step * factor}
					value={Number((value * factor).toFixed(4))}
					onChange={set}
					disabled={disabled || locked}
				/>
				<InputNumber
					aria-label={label}
					size="small"
					value={Number((value * factor).toFixed(4))}
					min={min * factor}
					max={max * factor}
					step={step * factor}
					onChange={set}
					disabled={disabled || locked}
				/>
				<Button
					type="text"
					size="small"
					disabled={disabled || locked || initial === value}
					onClick={() => set(initial)}
					aria-label={t('glass.resetField', { field: label })}
				>
					{t('glass.reset')}
				</Button>
			</div>
		);
	}
	function toggle(group: Group, key: 'enabled' | 'followComponent' | 'autoDensity') {
		const label = t(`glass.${key}`);
		return (
			<div className="glass-switch">
				<span>{label}</span>
				<Switch
					aria-label={label}
					checked={Boolean(Reflect.get(glass[group], key))}
					onChange={(v) => field(group, key, v)}
					disabled={disabled}
				/>
			</div>
		);
	}
	const material = glass[mode];
	const mat = (key: keyof typeof materialRanges) => number(mode, key);
	const original = parse(baseline)?.glass ?? presetConfig('fuyao');
	return (
		<section className="glass-editor" aria-label={t('glass.title')}>
			<div className="glass-editor-heading">
				<strong>{t('glass.title')}</strong>
				<Button
					disabled={disabled || !Object.hasOwn(doc, 'glass')}
					onClick={() => update(undefined)}
				>
					{t('glass.resetAll')}
				</Button>
			</div>
			<div className="glass-columns">
				<div className="glass-sample">
					<div className="glass-switch">
						<strong>{t('glass.preview')}</strong>
						<Segmented
							value={compare ? 'saved' : 'draft'}
							options={(['draft', 'saved'] as const).map((value) => ({
								value,
								label: t(`glass.${value}`)
							}))}
							onChange={(v) => setCompare(v === 'saved')}
						/>
					</div>
					<GlassPreview config={compare ? original : glass} dark={mode === 'dark'} />
				</div>
				<div className="glass-controls">
					<div className="glass-switch">
						<span>{t('glass.preset')}</span>
						<Select<Preset>
							aria-label={t('glass.preset')}
							value={glass.preset}
							disabled={disabled}
							options={presets.map((value) => ({ value, label: t(`glass.${value}`) }))}
							onChange={(v) => update(switchPreset(glass, v))}
						/>
					</div>
					<Segmented
						block
						value={mode}
						options={(['light', 'dark'] as const).map((value) => ({
							value,
							label: t(`glass.${value}`)
						}))}
						onChange={setMode}
					/>
					<div className="glass-switch">
						<label>
							{t('glass.tint')}{' '}
							<input
								type="color"
								aria-label={t('glass.tint')}
								value={material.tint}
								disabled={disabled}
								onChange={(e) => field(mode, 'tint', e.target.value)}
							/>
						</label>
						<Button
							size="small"
							type="text"
							disabled={disabled || material.tint === defaults[mode].tint}
							onClick={() => field(mode, 'tint', defaults[mode].tint)}
						>
							{t('glass.reset')}
						</Button>
					</div>
					{mat('opacity')}
					{mat('blur')}
					{mat('saturation')}
					{mat('brightness')}
					{mat('contrast')}
					<Collapse
						ghost
						items={[
							{
								key: 'lens',
								label: t('glass.refraction'),
								children: (
									<>
										{toggle('refraction', 'enabled')}
										{(['rim', 'edge', 'power'] as const).map((k) =>
											number('refraction', k, !glass.refraction.enabled)
										)}
									</>
								)
							},
							{
								key: 'light',
								label: t('glass.lighting'),
								children: (
									<>
										{mat('rimLight')}
										{mat('bevel')}
										{mat('shadow')}
									</>
								)
							},
							{
								key: 'adaptive',
								label: t('glass.adaptation'),
								children: (
									<>
										{mat('thin')}
										{mat('dense')}
										{toggle('adaptation', 'autoDensity')}
										{number('adaptation', 'density', glass.adaptation.autoDensity)}
										<div className="glass-switch">
											<span>{t('glass.ink')}</span>
											<Select
												aria-label={t('glass.ink')}
												disabled={disabled}
												options={inks.map((value) => ({ value, label: t(`glass.ink.${value}`) }))}
												value={glass.adaptation.ink}
												onChange={(v) => field('adaptation', 'ink', v)}
											/>
										</div>
										{number('adaptation', 'threshold', glass.adaptation.ink !== 'auto')}
										<small>{t('glass.legible')}</small>
									</>
								)
							},
							{
								key: 'shape',
								label: t('glass.shape'),
								children: (
									<>
										{toggle('shape', 'followComponent')}
										{number('shape', 'radius', glass.shape.followComponent)}
										{number('shape', 'smoothing', glass.shape.followComponent)}
									</>
								)
							}
						]}
					/>
				</div>
			</div>
		</section>
	);
}
