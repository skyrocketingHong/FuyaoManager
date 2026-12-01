import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert } from 'antd';
import { t } from '../lib/i18n/index';
import PageLoading from './PageLoading';
import './amap-frame.css';

export type MapPosition = [lng: number, lat: number];

type MapPoint = {
	id: string;
	position: MapPosition;
	title: string;
};

type MapProps = {
	mapKey: string;
	title: string;
	className: string;
} & (
	| { mode: 'pick'; getCenter: () => MapPosition; onPick: (position: MapPosition) => void; hint: string }
	| { mode: 'album'; points: MapPoint[]; onMarker: (id: string) => void }
);

function isPosition(value: unknown): value is MapPosition {
	return Array.isArray(value) && value.length === 2 &&
		typeof value[0] === 'number' && Number.isFinite(value[0]) && Math.abs(value[0]) <= 180 &&
		typeof value[1] === 'number' && Number.isFinite(value[1]) && Math.abs(value[1]) <= 90;
}

export default function AMapFrame(props: MapProps) {
	return <MapFrameInstance key={props.mapKey} {...props} />;
}

function MapFrameInstance(props: MapProps) {
	const [state, setState] = useState<'loading' | 'ready' | 'failed'>(props.mapKey ? 'loading' : 'failed');
	const channel = useRef<MessagePort | null>(null);
	const deadline = useRef<number | undefined>(undefined);
	const latest = useRef(props);
	useLayoutEffect(() => {
		latest.current = props;
	}, [props]);

	useEffect(() => {
		if (!props.mapKey) return;
		deadline.current = window.setTimeout(() => {
			channel.current?.close();
			setState('failed');
		}, 20_000);
		return () => {
			window.clearTimeout(deadline.current);
			channel.current?.close();
			channel.current = null;
		};
	}, [props.mapKey]);

	const points = props.mode === 'album' ? props.points : undefined;
	useEffect(() => {
		if (points) channel.current?.postMessage({ type: 'points', points });
	}, [points]);

	function connect(frame: HTMLIFrameElement) {
		const target = frame.contentWindow;
		if (!target || channel.current) return;
		const { port1, port2 } = new MessageChannel();
		channel.current = port1;
		let ready = false;
		const fail = () => {
			window.clearTimeout(deadline.current);
			port1.close();
			setState('failed');
		};
		port1.onmessage = ({ data }) => {
			if (!data || typeof data !== 'object') return;
			if (data.type === 'failed') {
				fail();
				return;
			}
			if (data.type === 'ready') {
				window.clearTimeout(deadline.current);
				ready = true;
				setState('ready');
				return;
			}
			if (!ready) return;
			const current = latest.current;
			if (current.mode === 'pick' && data.type === 'pick' && isPosition(data.position)) {
				current.onPick(data.position);
			}
			if (current.mode === 'album' && data.type === 'marker' && typeof data.id === 'string' &&
				current.points.some((point) => point.id === data.id)) {
				current.onMarker(data.id);
			}
		};
		port1.onmessageerror = fail;
		const options = props.mode === 'pick' ? { center: props.getCenter() } : { points: props.points };
		// The sandbox has an opaque origin. A private port carries all replies.
		target.postMessage({ type: 'init', key: props.mapKey, mode: props.mode, ...options }, '*', [port2]);
	}

	if (state === 'failed') {
		return <Alert type="warning" showIcon title={t('footprints.mapUnavailable')} description={t('footprints.mapUnavailableBody')} />;
	}

	return (
		<>
			{state === 'loading' && <PageLoading spec="section" />}
			{state === 'ready' && props.mode === 'pick' && <p>{props.hint}</p>}
			<iframe
				src="/_amap/frame.html"
				sandbox="allow-scripts"
				referrerPolicy="origin"
				title={props.title}
				className={`amap-frame ${props.className}`}
				aria-hidden={state === 'loading' || undefined}
				tabIndex={state === 'loading' ? -1 : undefined}
				onLoad={(event) => connect(event.currentTarget)}
			/>
		</>
	);
}
