import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert } from 'antd';
import { t } from '../lib/i18n/index';
import IntegrationLink from './IntegrationLink';
import { RetryButton } from 'manager-ui/buttons';
import { PageLoading } from 'manager-ui/indicators';
import './amap-frame.css';

export type MapPosition = [lng: number, lat: number];
type MapFailure = 'missingKey' | 'proxy' | 'script' | 'map' | 'timeout' | 'unknown';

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

async function requestMapTicket(signal: AbortSignal): Promise<{ ticket: string; renewAt: number }> {
	const startedAt = Date.now();
	const response = await fetch('/_AMapService/frame-ticket', { method: 'POST', mode: 'same-origin', signal });
	if (!response.ok) throw new Error('Map proxy unavailable');
	const { ticket, expiresIn } = await response.json();
	if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{1,512}$/.test(ticket) ||
		!Number.isSafeInteger(expiresIn) || expiresIn <= 0 || expiresIn * 1000 > 0x7fffffff) {
		throw new Error('Invalid map ticket');
	}
	const lifetime = expiresIn * 1000;
	return { ticket, renewAt: startedAt + lifetime - Math.min(60_000, lifetime / 10) };
}

export default function AMapFrame(props: MapProps) {
	const [generation, setGeneration] = useState(0);
	const renew = useCallback(() => setGeneration((previous) => previous + 1), []);
	return <MapFrameInstance key={`${generation}:${props.mode}:${props.mapKey}`} renew={renew} {...props} />;
}

function MapFrameInstance(props: MapProps & { renew: () => void }) {
	const [state, setState] = useState<'loading' | 'ready' | MapFailure>(props.mapKey ? 'loading' : 'missingKey');
	const [ticket, setTicket] = useState('');
	const channel = useRef<MessagePort | null>(null);
	const deadline = useRef<number | undefined>(undefined);
	const renewAt = useRef(Infinity);
	const latest = useRef(props);
	useLayoutEffect(() => {
		latest.current = props;
	}, [props]);

	const failed = state !== 'loading' && state !== 'ready';
	const { renew } = props;
	useEffect(() => {
		if (failed) return;
		const controller = new AbortController();
		let renewal: number | undefined;
		let ticketIssued = false;
		deadline.current = window.setTimeout(() => {
			controller.abort();
			setState(ticketIssued ? 'timeout' : 'proxy');
		}, 20_000);
		async function load() {
			try {
				const access = await requestMapTicket(controller.signal);
				if (controller.signal.aborted) return;
				const remaining = access.renewAt - Date.now();
				if (remaining <= 0) throw new Error('Expired map ticket');
				renewAt.current = access.renewAt;
				ticketIssued = true;
				setTicket(access.ticket);
				renewal = window.setTimeout(renew, remaining);
			} catch {
				if (!controller.signal.aborted) setState('proxy');
			}
		}
		function renewIfVisible() {
			if (!document.hidden && Date.now() >= renewAt.current) renew();
		}
		void load();
		document.addEventListener('visibilitychange', renewIfVisible);
		window.addEventListener('pageshow', renewIfVisible);
		return () => {
			controller.abort();
			window.clearTimeout(renewal);
			window.clearTimeout(deadline.current);
			document.removeEventListener('visibilitychange', renewIfVisible);
			window.removeEventListener('pageshow', renewIfVisible);
			if (channel.current) {
				channel.current.onmessage = null;
				channel.current.onmessageerror = null;
				channel.current.close();
			}
			channel.current = null;
		};
	}, [failed, renew]);

	const points = props.mode === 'album' ? props.points : undefined;
	useEffect(() => {
		if (points) channel.current?.postMessage({ type: 'points', points });
	}, [points]);

	function connect(frame: HTMLIFrameElement) {
		const target = frame.contentWindow;
		if (!target || channel.current) return;
		if (Date.now() >= renewAt.current) {
			renew();
			return;
		}
		const { port1, port2 } = new MessageChannel();
		channel.current = port1;
		let ready = false;
		port1.onmessage = ({ data }) => {
			if (!data || typeof data !== 'object') return;
			if (data.type === 'failed') {
				setState(data.reason === 'script' || data.reason === 'map' ? data.reason : 'unknown');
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
		port1.onmessageerror = () => setState('unknown');
		const options = props.mode === 'pick' ? { center: props.getCenter() } : { points: props.points };
		// The sandbox has an opaque origin. A private port carries all replies.
		target.postMessage({ type: 'init', key: props.mapKey, ticket, mode: props.mode, ...options }, '*', [port2]);
	}

	if (state !== 'loading' && state !== 'ready') {
		const message = t(`footprints.mapFailure.${state}`);
		return <Alert type="warning" showIcon title={t('footprints.mapUnavailable')}
			description={props.mode === 'pick' ? t('footprints.mapFailureWithCoordinates', { message }) : message}
			action={<div className="control-group">
				{state !== 'missingKey' && <RetryButton onClick={renew} />}
				<IntegrationLink service="map" />
			</div>} />;
	}

	return (
		<>
			{state === 'ready' && props.mode === 'pick' && <p>{props.hint}</p>}
			<div className={`amap-viewport ${props.className}`}>
				{ticket && <iframe
					src="/_amap/frame.html"
					sandbox="allow-scripts"
					referrerPolicy="origin"
					title={props.title}
					className="amap-frame"
					aria-hidden={state === 'loading' || undefined}
					tabIndex={state === 'loading' ? -1 : undefined}
					onLoad={(event) => connect(event.currentTarget)}
				/>}
				{state === 'loading' && <PageLoading spec="fill" />}
			</div>
		</>
	);
}
