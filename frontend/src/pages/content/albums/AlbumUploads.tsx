import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Alert, Button, Flex, Progress } from 'antd';
import { currentAuthGeneration } from '../../../lib/api/client';
import type { ContentTarget } from '../../../lib/api/content';
import { newRequestId } from '../../../lib/api/delivery';
import { getAlbumUpload, processAlbums, uploadAlbumPhoto } from '../../../lib/api/management';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { t, type MessageKey } from '../../../lib/i18n';
import { sessionSnapshot } from '../../../lib/session';

type Phase = 'waiting' | 'sending' | 'checking' | 'queued' | 'running' | 'succeeded' |
	'failed' | 'unknown' | 'cancelled' | 'invalid' | 'retry';
type Item = {
	id: string;
	file?: File;
	taskId?: string;
	phase: Phase;
	percent: number;
	error?: MessageKey;
	detail?: string;
};

const concurrency = 2;

// Only persist opaque operation IDs. The server resolves each one against the actor and library.
function restore(key: string | undefined): Item[] {
	if (!key) return [];
	try {
		const saved: { id: string; taskId?: string }[] = JSON.parse(sessionStorage.getItem(key) ?? '[]');
		return saved.filter(({ id, taskId }) => /^[a-f0-9-]{36}$/.test(id) &&
			(!taskId || typeof taskId === 'string')).map(({ id, taskId }) =>
				({ id, taskId, phase: 'checking', percent: taskId ? 100 : 0 }));
	} catch {
		return [];
	}
}

function duplicate(a: File, b: File) {
	return a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
}

export function useAlbumUploads(target: ContentTarget | undefined, blocked: boolean, changed: () => void) {
	const actor = sessionSnapshot().user?.id;
	const key = actor && target ? JSON.stringify(['album-uploads', actor, target]) : undefined;
	const [items, setItems] = useState<Item[]>(() => restore(key));
	const [dragging, setDragging] = useState(false);
	const [generation] = useState(currentAuthGeneration);
	const active = useRef(new Map<string, AbortController>());
	const onChange = useRef(changed);
	onChange.current = changed;
	const valid = () => generation === currentAuthGeneration();
	const update = (id: string, patch: Partial<Item>) => setItems((old) =>
		old.map(item => item.id === id ? { ...item, ...patch } : item));

	useEffect(() => () => {
		for (const request of active.current.values()) request.abort();
		active.current.clear();
	}, []);

	useEffect(() => {
		if (!key || !valid()) return;
		const pending = items.filter(item => !['invalid', 'waiting', 'cancelled', 'succeeded'].includes(item.phase))
			.map(({ id, taskId }) => ({ id, taskId }));
		try {
			if (pending.length) sessionStorage.setItem(key, JSON.stringify(pending));
			else sessionStorage.removeItem(key);
		} catch { /* Browsers can disable tab storage. In-memory recovery still works. */ }
	}, [items, key]);

	async function run(item: Item, scope: ContentTarget, request: AbortController) {
		const { id, file } = item;
		const { signal } = request;
		const live = () => !signal.aborted && valid();
		const patch = (values: Partial<Item>) => { if (live()) update(id, values); };
		try {
			// A manual retry always reads the original receipt before sending bytes again.
			if (item.phase !== 'waiting') {
				const { tasks, receipt } = await getAlbumUpload(scope, id, signal);
				if (!live()) return;
				const taskId = item.taskId ?? receipt?.taskId;
				const task = tasks.find(entry => entry.id === taskId);
				if (task && task.status !== 'failed') {
					patch({ taskId, phase: task.status, percent: 100, error: undefined, detail: undefined });
					if (task.status === 'succeeded') onChange.current();
					return;
				}
				if (taskId && !task) {
					patch({ phase: 'unknown', error: 'albums.taskReadFailed' });
					return;
				}
				if (receipt || task) {
					if (item.phase !== 'retry') {
						patch({ taskId, phase: 'failed', percent: 100, error: 'albums.indexOnly', detail: task?.failure?.message });
						return;
					}
					const retry = await processAlbums(scope);
					if (live()) {
						patch({ phase: 'queued', taskId: retry.taskId, error: undefined, detail: undefined });
						onChange.current();
					}
					return;
				}
				if (item.phase !== 'retry' || !file) {
					patch({ phase: 'unknown', error: file ? item.error ?? 'albums.noReceipt' : 'albums.reselect' });
					return;
				}
			}
			if (!file || !live()) return;
			patch({ phase: 'sending', error: undefined, percent: 0 });
			const accepted = await uploadAlbumPhoto(scope, file, {
				uploadId: id, signal, onProgress: percent => patch({ percent })
			});
			if (!accepted.path || !accepted.taskId) throw new TypeError('Missing upload receipt');
			if (live()) {
				patch({ taskId: accepted.taskId, phase: 'queued', percent: 100 });
				onChange.current();
			}
		} catch (error) {
			patch({ phase: 'unknown', error: apiErrorKey(error) ?? 'error.generic' });
		} finally {
			if (active.current.get(id) === request) active.current.delete(id);
		}
	}

	useEffect(() => {
		if (!target || blocked || !valid()) return;
		for (const item of items) {
			if (active.current.size >= concurrency) break;
			if (!['waiting', 'retry', 'checking'].includes(item.phase) || active.current.has(item.id)) continue;
			const request = new AbortController();
			active.current.set(item.id, request);
			void run(item, target, request);
		}
	}, [items, target, blocked]);

	const poll = items.some(item => item.phase === 'queued' || item.phase === 'running');
	useEffect(() => {
		if (!poll) return;
		const timer = window.setInterval(() => {
			setItems(old => old.map(item => item.phase === 'queued' || item.phase === 'running'
				? { ...item, phase: 'checking' } : item));
		}, 3000);
		return () => window.clearInterval(timer);
	}, [poll]);

	function add(files: File[]) {
		if (!target || blocked || !valid()) return;
		const batch = files.map(file => ({ file, id: newRequestId() }));
		setItems(old => {
			const next = old.filter(item => item.phase !== 'succeeded' && item.phase !== 'cancelled');
			for (const { file, id } of batch) {
				let error: MessageKey | undefined;
				if (!file.size || file.size > 40 * 1024 * 1024) error = 'albums.fileSize';
				else if (file.type ? !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) :
					!/[.](jpe?g|png|webp)$/i.test(file.name)) error = 'albums.fileFormat';
				else if (next.some(item => item.file && item.phase !== 'invalid' && duplicate(item.file, file))) {
					error = 'albums.duplicate';
				}
				next.push({ id, file, phase: error ? 'invalid' : 'waiting', percent: 0, error });
			}
			return next;
		});
	}

	const busy = items.some(item => ['waiting', 'sending', 'retry'].includes(item.phase));
	const dropHandlers = {
		onDragOver(event: DragEvent) {
			if (!event.dataTransfer.types.includes('Files')) return;
			event.preventDefault();
			event.dataTransfer.dropEffect = target && !blocked && !busy ? 'copy' : 'none';
			setDragging(!!target && !blocked && !busy);
		},
		onDragLeave() { setDragging(false); },
		onDropCapture(event: DragEvent) {
			if (!event.dataTransfer.types.includes('Files')) return;
			event.preventDefault();
			event.stopPropagation();
			setDragging(false);
			if (!busy) add(Array.from(event.dataTransfer.files));
		}
	};

	const progress = items.length ? Math.floor(items.reduce((n, item) => n + item.percent, 0) / items.length) : 0;
	const panel = <>
		{dragging && <Alert type="info" title={t('albums.drop')} />}
		{items.length > 0 && <Flex vertical gap="small">
			<Progress aria-label={t('albums.upload')} percent={progress}
				status={items.some(item => ['unknown', 'failed', 'invalid'].includes(item.phase)) ? 'exception' : 'normal'} />
			{items.map(item => <Flex key={item.id} align="center" gap="small" wrap>
				<span style={{ overflowWrap: 'anywhere', flex: '1 1 12rem' }}>
					{item.file?.name ?? t('albums.restored', { id: item.id.slice(0, 8) })}
				</span>
				<span>{t(`albums.queue.${item.phase}`)} {item.phase === 'sending' && `${item.percent}%`}</span>
				{item.error && <span role="alert">{t(item.error)} {item.detail}</span>}
				{['waiting', 'sending'].includes(item.phase) && <Button size="small" onClick={() => {
					const request = active.current.get(item.id);
					request?.abort();
					active.current.delete(item.id);
					update(item.id, { phase: request ? 'checking' : 'cancelled', error: undefined });
				}}>{t('common.cancel')}</Button>}
				{['unknown', 'failed'].includes(item.phase) && <Button size="small" disabled={blocked || busy}
					onClick={() => update(item.id, { phase: 'retry' })}>
					{t(item.phase === 'failed' || item.file ? 'common.retry' : 'common.refresh')}
				</Button>}
				{['invalid', 'cancelled', 'unknown', 'failed', 'succeeded'].includes(item.phase) &&
					<Button type="text" size="small" onClick={() => setItems(old => old.filter(other => other.id !== item.id))}>
						{t('albums.dismiss')}
					</Button>}
			</Flex>)}
		</Flex>}
	</>;
	return { active: busy, add, dropHandlers, panel };
}
