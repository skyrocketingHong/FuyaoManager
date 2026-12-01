import { useEffect, useId, useRef, useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, Modal } from 'antd';
import Icon from '../../../components/icons/Icon';
import PageLoading from '../../../components/PageLoading';
import { t } from '../../../lib/i18n/index';
import type { FootprintCity, FootprintPlace } from '../../../lib/api/management';

type FootprintFields = Pick<FootprintCity | FootprintPlace, 'id' | 'name' | 'visitDate' | 'coordinates' | 'description'>;

interface AMapLike {
	Map: new (
		el: HTMLElement,
		opts?: Record<string, unknown>
	) => {
		on: (
			event: string,
			cb: (e: { lnglat: { getLng: () => number; getLat: () => number } }) => void
		) => void;
		destroy?: () => void;
	};
}

declare global {
	interface Window {
		AMap?: AMapLike;
		_AMapSecurityConfig?: { serviceHost?: string; securityJsCode?: string };
	}
}

// loadAMap injects the AMap script once per key.
const amapLoads = new Map<string, Promise<AMapLike | null>>();
function loadAMap(key: string, serviceHost?: string): Promise<AMapLike | null> {
	if (!key) return Promise.resolve(null);
	const cached = amapLoads.get(key);
	if (cached) return cached;
	const load = new Promise<AMapLike | null>((resolve) => {
		if (serviceHost) {
			window._AMapSecurityConfig = { serviceHost };
		}
		const existing = document.querySelector<HTMLScriptElement>('script[data-amap-key]');
		const settle = () => {
			if (window.AMap) resolve(window.AMap);
			else resolve(null);
		};
		if (existing) {
			existing.addEventListener('load', settle);
			existing.addEventListener('error', () => resolve(null));
			if (window.AMap) settle();
			return;
		}
		const script = document.createElement('script');
		script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`;
		script.async = true;
		script.dataset.amapKey = key;
		script.addEventListener('load', settle);
		script.addEventListener('error', () => resolve(null));
		document.head.appendChild(script);
	});
	amapLoads.set(key, load);
	return load;
}

export default function FootprintEditorDialog({
	open,
	title,
	record,
	mapKey,
	mapServiceHost,
	mapSecurityCodeSet,
	hasDuplicateId,
	onApply,
	onDirty,
	onClose,
	afterClose
}: {
	open: boolean;
	title: string;
	record: FootprintCity | FootprintPlace;
	mapKey: string;
	mapServiceHost: string;
	/** A security code is stored for this scope; the console picker cannot use it. */
	mapSecurityCodeSet?: boolean;
	hasDuplicateId: (id: string) => boolean;
	onApply: (fields: FootprintFields) => void;
	onDirty: (dirty: boolean) => void;
	onClose: () => void;
	afterClose: () => void;
}) {
	const [form] = Form.useForm<FootprintFields>();
	const formId = useId();
	const mapId = useId();
	const mapHost = useRef<HTMLDivElement>(null);
	const [showMap, setShowMap] = useState(false);
	const [mapState, setMapState] = useState<'loading' | 'ready' | 'failed'>('loading');

	// Initialize the picker map when a target is selected.
	useEffect(() => {
		if (!open || !showMap) return;
		let cancelled = false;
		let map: InstanceType<AMapLike['Map']> | undefined;
		setMapState('loading');
		void loadAMap(mapKey, mapServiceHost).then((AMap) => {
			if (cancelled || !mapHost.current) return;
			if (!AMap) {
				setMapState('failed');
				return;
			}
			try {
				const { lng, lat } = form.getFieldValue('coordinates') ?? record.coordinates;
				map = new AMap.Map(mapHost.current, { zoom: 11, center: [lng, lat] });
				map.on('click', (event) => {
					if (cancelled) return;
					const next = { lng: event.lnglat.getLng(), lat: event.lnglat.getLat() };
					form.setFieldValue('coordinates', next);
					onDirty(true);
				});
				setMapState('ready');
			} catch {
				setMapState('failed');
			}
		});
		return () => {
			cancelled = true;
			map?.destroy?.();
		};
	}, [open, showMap, mapKey, mapServiceHost, form, record, onDirty]);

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
				onFinish={onApply}
			>
				<div className="footprint-fields">
					<Form.Item name={['name', 'zh']} label={t('footprints.fieldNameZh')} rules={[{ required: true, whitespace: true }]}>
						<Input autoFocus />
					</Form.Item>
					<Form.Item name={['name', 'en']} label={t('footprints.fieldNameEn')} rules={[{ required: true, whitespace: true }]}>
						<Input />
					</Form.Item>
					<Form.Item name="visitDate" label={t('footprints.fieldDate')} rules={[{ required: true, pattern: /^\d{8}$/, message: t('footprints.dateInvalid') }]}>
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
				<Button icon={<Icon name="globe" size={16} />} aria-expanded={showMap} aria-controls={showMap ? mapId : undefined} onClick={() => setShowMap((show) => !show)}>
					{t('footprints.pick')}
				</Button>
				{showMap && (
					<section id={mapId} className="footprint-map" aria-label={t('footprints.pickerTitle')}>
						{mapState === 'loading' && <PageLoading spec="section" />}
						{mapState === 'failed' && <Alert type="warning" showIcon title={t('footprints.mapUnavailable')} description={t(
							mapSecurityCodeSet && !mapServiceHost ? 'footprints.mapNeedsServiceHost' : 'footprints.mapUnavailableBody'
						)} />}
						{mapState === 'ready' && <p>{t('footprints.picking')}</p>}
						<div ref={mapHost} hidden={mapState === 'failed'} className="footprint-map-canvas" />
					</section>
				)}
				<Form.Item name="description" label={t('footprints.description')} className="footprint-description">
					<Input.TextArea rows={3} classNames={{ textarea: 'auto-grow-field' }} />
				</Form.Item>
			</Form>
		</Modal>
	);
}
