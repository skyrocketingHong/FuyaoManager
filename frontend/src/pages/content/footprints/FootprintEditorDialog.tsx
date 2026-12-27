import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button, Form, Input, InputNumber, Modal } from 'antd';
import AMapFrame from '../../../components/AMapFrame';
import { ContentMapKey } from '../../../components/ContentScopeProvider';
import { surfaceEasing, surfaceFrame } from '../../../lib/ui/anchorMotion';
import { validCalendarDate } from '../../../lib/time/index';
import Icon from '../../../components/icons/Icon';
import { t } from '../../../lib/i18n/index';
import type { FootprintCity, FootprintPlace } from '../../../lib/api/management';

export type FootprintFields = Pick<FootprintCity | FootprintPlace, 'id' | 'name' | 'visitDate' | 'coordinates' | 'description' | 'category' | 'visits'>;

function dateRule(_: unknown, value: string) {
	const date = String(value ?? '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
	return validCalendarDate(date) ? Promise.resolve() : Promise.reject(new Error(t('footprints.dateInvalid')));
}

export default function FootprintEditorDialog({
	open,
	title,
	record,
	hasDuplicateId,
	onApply,
	onDirty,
	onClose,
	afterClose
}: {
	open: boolean;
	title: string;
	record: FootprintCity | FootprintPlace;
	hasDuplicateId: (id: string) => boolean;
	onApply: (fields: FootprintFields) => void;
	onDirty: (dirty: boolean) => void;
	onClose: () => void;
	afterClose: () => void;
}) {
	const [form] = Form.useForm<FootprintFields>();
	const formId = useId();
	const mapId = useId();
	const [showMap, setShowMap] = useState(false);
	const mapPanel = useRef<HTMLElement>(null);
	const toggle = useRef<HTMLButtonElement>(null);
	const before = useRef<Array<readonly [HTMLElement, DOMRect]>>([]);
	const animations = useRef<Animation[]>([]);
	const inputDuration = useRef(200);

	const cancelMotion = () => {
		animations.current.forEach((animation) => animation.cancel());
		animations.current = [];
	};
	useLayoutEffect(() => () => cancelMotion(), []);

	useLayoutEffect(() => {
		const previous = before.current;
		before.current = [];
		if (!open) {
			cancelMotion();
			return;
		}
		if (!previous.length) return;
		const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
		if (preference.matches) {
			const element = showMap ? mapPanel.current : previous[0]?.[0];
			const fade = element?.animate?.([{ opacity: 0.6 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
			if (fade) animations.current = [fade];
			return;
		}

		previous.forEach(([element, old]) => {
			const layout = element.getBoundingClientRect();
			const x = old.left - layout.left;
			const y = old.top - layout.top;
			if (!x && !y) return;
			animations.current.push(element.animate([
				{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }
			], { duration: inputDuration.current, easing: 'ease-in-out' }));
		});

		const element = mapPanel.current;
		if (showMap && element && toggle.current) {
			const layout = element.getBoundingClientRect();
			const source = toggle.current.getBoundingClientRect();
			if (layout.width && layout.height && source.width && source.height) {
				animations.current.push(element.animate([
					{
						...surfaceFrame({ left: source.left, top: source.bottom, width: source.width, height: 8 }, layout),
						transformOrigin: 'top left'
					},
					{ transform: 'none', transformOrigin: 'top left' }
				], { duration: inputDuration.current, easing: surfaceEasing }));
			}
		}
	}, [open, showMap]);

	useLayoutEffect(() => {
		const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
		const reduce = () => { if (preference.matches) cancelMotion(); };
		window.addEventListener('resize', cancelMotion);
		preference.addEventListener('change', reduce);
		return () => {
			window.removeEventListener('resize', cancelMotion);
			preference.removeEventListener('change', reduce);
		};
	}, []);

	return (
		<Modal
			open={open}
			title={title}
			afterClose={afterClose}
			onCancel={onClose}
			okText={t('footprints.apply')}
			cancelText={t('common.cancel')}
			okButtonProps={{ htmlType: 'submit', form: formId }}
		>
			<Form
				id={formId}
				form={form}
				layout="vertical"
				initialValues={record}
				scrollToFirstError={{ focus: true }}
				validateTrigger="onBlur"
				onValuesChange={() => onDirty(true)}
				onFinish={(fields) => onApply({ ...fields, visits: fields.visits ?? [] })}
			>
				<div className="footprint-fields">
					<Form.Item name={['name', 'zh']} label={t('footprints.fieldNameZh')} rules={[{ required: true, whitespace: true }]}>
						<Input autoFocus />
					</Form.Item>
					<Form.Item name={['name', 'en']} label={t('footprints.fieldNameEn')} rules={[{ required: true, whitespace: true }]}>
						<Input />
					</Form.Item>
					<Form.Item name="visitDate" label={t('footprints.fieldDate')} rules={[{ required: true, validator: dateRule }]}>
						<Input inputMode="numeric" maxLength={8} />
					</Form.Item>
					<Form.Item name="id" label={t('footprints.fieldId')} rules={[
						{ required: true, pattern: /^[a-zA-Z0-9_-]{1,64}$/, message: t('footprints.idInvalid') },
						{ validator: (_, id: string) => hasDuplicateId(id) ? Promise.reject(new Error(t('footprints.duplicateId'))) : Promise.resolve() }
					]}>
						<Input maxLength={64} autoCapitalize="none" spellCheck={false} />
					</Form.Item>
					<Form.Item name={['coordinates', 'lng']} label={t('footprints.longitude')} rules={[{ required: true, type: 'number', min: 73, max: 136 }]}>
						<InputNumber min={73} max={136} step={0.000001} className="footprint-coordinate-input" />
					</Form.Item>
					<Form.Item name={['coordinates', 'lat']} label={t('footprints.latitude')} rules={[{ required: true, type: 'number', min: 18, max: 54 }]}>
						<InputNumber min={18} max={54} step={0.000001} className="footprint-coordinate-input" />
					</Form.Item>
				</div>
				<Button ref={toggle} icon={<Icon name="globe" size={16} />} aria-expanded={showMap}
					aria-controls={showMap ? mapId : undefined} onClick={(event) => {
						const pointer = 'pointerType' in event.nativeEvent && event.nativeEvent.pointerType;
						inputDuration.current = event.detail === 0 ? 150 : pointer && pointer !== 'mouse' ? 300 : 200;
						const targets = event.currentTarget.closest('.ant-modal-container')?.querySelectorAll<HTMLElement>('.footprint-description, .ant-modal-footer');
						if (typeof event.currentTarget.animate === 'function' && targets) {
							before.current = Array.from(targets, (element) => [element, element.getBoundingClientRect()] as const);
							cancelMotion();
						}
						setShowMap((show) => !show);
					}}>
					{t('footprints.pick')}
				</Button>
				{open && showMap && (
					<section ref={mapPanel} id={mapId} className="footprint-map" aria-label={t('footprints.pickerTitle')}>
						<ContentMapKey>{(mapKey) => (
							<AMapFrame
								mode="pick"
								mapKey={mapKey}
								title={t('footprints.pickerTitle')}
								hint={t('footprints.picking')}
								className="footprint-map-canvas"
								getCenter={() => {
									const { lng, lat } = form.getFieldValue('coordinates') ?? record.coordinates;
									return [lng, lat];
								}}
								onPick={([lng, lat]) => {
									form.setFieldValue('coordinates', { lng, lat });
									onDirty(true);
								}}
							/>
						)}</ContentMapKey>
					</section>
				)}
				<Form.Item name="category" label={t('footprints.category')} className="footprint-description">
					<Input />
				</Form.Item>
				<Form.List name="visits" rules={[{
					validator: async (_, values: FootprintFields['visits']) => {
						const dates = [form.getFieldValue('visitDate'), ...(values ?? []).map((visit) => visit?.date)];
						if (dates.length !== new Set(dates).size) throw new Error(t('footprints.duplicateVisit'));
					}
				}]}>
					{(visits, { add, remove }, { errors }) => <>
						{visits.map(({ key, name }) => (
							<div className="footprint-fields" key={key}>
								<Form.Item name={[name, 'date']} label={t('footprints.returnDate')} rules={[{ required: true, validator: dateRule }]}>
									<Input inputMode="numeric" maxLength={8} />
								</Form.Item>
								<Form.Item name={[name, 'description']} label={t('footprints.description')}>
									<Input />
								</Form.Item>
								<Button type="text" danger onClick={() => remove(name)}>{t('footprints.removeVisit')}</Button>
							</div>
						))}
						<Form.ErrorList errors={errors} />
						<Button onClick={() => add({ date: '' })}>{t('footprints.addVisit')}</Button>
					</>}
				</Form.List>
				<Form.Item name="description" label={t('footprints.description')} className="footprint-description">
					<Input.TextArea rows={3} classNames={{ textarea: 'auto-grow-field' }} />
				</Form.Item>
			</Form>
		</Modal>
	);
}
