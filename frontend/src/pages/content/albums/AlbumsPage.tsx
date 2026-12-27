import ContentImpactAction from '../ContentImpactAction';
import { useCallback, useEffect, useRef, useState, type Key } from 'react';
import { Alert, Button, Empty, Input, Select, Upload, type TableRef } from 'antd';
import { discardDraftOptions, useConfirmDialog } from '../../../lib/ui/confirmation';
import { useFeedback } from '../../../lib/ui/feedback';
import { RetryButton } from 'manager-ui/buttons';
import { useAnchoredPickerMotion, usePageHeader } from 'manager-ui/forms';
import { PageLoading } from 'manager-ui/indicators';
import { useTableEditMotion, useTableRowMotion } from 'manager-ui/tables';
import Icon from '../../../components/icons/Icon';
import { useContentScope } from '../../../components/ContentScopeProvider';
import type { ModalMotionOrigin } from '../../../components/useAnchoredModalMotion';
import { BatchPhotos, galleryMatches, GalleryFiltersButton, type GalleryFilters } from './GalleryTools';
import AlbumDialogs, { type AlbumDialog } from './AlbumDialogs';
import { useAlbumUploads } from './AlbumUploads';
import AlbumPhotos, { type PhotoRemoval } from './AlbumPhotos';
import AlbumMap from './AlbumMap';
import { mergeAlbumDraft, validAlbumCover } from './mergeAlbumDraft';
import { useAdminQuery } from '../../../lib/admin/requests';
import { currentAuthGeneration, isTemporaryReadFailure } from '../../../lib/api/client';
import type { ContentTarget } from '../../../lib/api/content';
import {
	deleteAlbumPhoto,
	getAlbums,
	getAlbumYear,
	getSite,
	listMediaTasks,
	processAlbums,
	putAlbumYear,
	type AlbumPhotoEntry,
	type AlbumYear
} from '../../../lib/api/management';
import { useUnsavedGuard } from '../../../lib/editing/useUnsavedGuard';
import { t, type MessageKey } from '../../../lib/i18n/index';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { queryValue, usePageQuery } from '../../../lib/navigation/query';
import './albums.css';

type AlbumSnapshot = Awaited<ReturnType<typeof getAlbumYear>>;
type AlbumWrite = 'retry' | 'save' | 'remove' | 'merge';

function selectedYear(years: string[], params: URLSearchParams) {
	const requested = queryValue(params, 'year');
	return requested && years.includes(requested) ? requested : (years[0] ?? '');
}

export default function AlbumsPage() {
	const scope = useContentScope();
	return (
		<AlbumWorkspace
			key={`${scope.key}:${currentAuthGeneration()}`}
			target={scope.target}
			canEdit={scope.canEdit}
		/>
	);
}

function AlbumWorkspace({ target, canEdit }: { target?: ContentTarget; canEdit?: boolean }) {
	const confirmDialog = useConfirmDialog();
	const feedback = useFeedback();
	const [params, setParams] = usePageQuery();
	const search = (queryValue(params, 'q') ?? '').slice(0, 150);
	const index = useAdminQuery(
		useCallback((signal) => (target ? getAlbums(target, signal) : Promise.resolve(null)), [target]),
		{ retainOnError: true }
	);
	const tasks = useAdminQuery(
		useCallback((signal) => (target ? listMediaTasks(target, signal) : Promise.resolve([])), [target]),
		{ retainOnError: true }
	);
	const permissions = useAdminQuery(
		useCallback(
			() =>
				typeof target === 'string' && canEdit === undefined ? getSite(target) : Promise.resolve(null),
			[target, canEdit]
		)
	);
	const editable =
		canEdit ?? (permissions.data?.role === 'owner' || permissions.data?.role === 'editor');
	const years = [...new Set(index.data?.index.years ?? [])].sort((a, b) => b - a).map(String);
	const year = selectedYear(years, params);
	const [selected, setSelected] = useState<Key[]>([]);
	const filters: GalleryFilters = {
		month: params.get('month') ?? undefined,
		camera: params.get('camera') ?? undefined,
		lens: params.get('lens') ?? undefined,
		place: params.get('place') ?? undefined
	};
	function changeFilters(next: GalleryFilters) {
		setSelected([]);
		setParams({
			month: next.month || null,
			camera: next.camera || null,
			lens: next.lens || null,
			place: next.place || null
		});
	}
	const photoTable = useRef<TableRef>(null);
	const captureEdit = useTableEditMotion(photoTable, year);

	const [snapshot, setSnapshot] = useState<{ key: string; data: AlbumSnapshot }>();
	const [draft, setDraft] = useState<{ key: string; album: AlbumYear }>();
	const [yearError, setYearError] = useState<{ key: string; message: MessageKey }>();
	const [reading, setReading] = useState('');
	const [write, setWrite] = useState<AlbumWrite | null>(null);
	const [writeError, setWriteError] = useState('');
	const [conflict, setConflict] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const [dialog, setDialog] = useState<AlbumDialog | null>(null);
	const [dialogOpen, setDialogOpen] = useState(false);
	const activeRead = useRef<AbortController | undefined>(undefined);
	const writing = useRef(false);
	const mounted = useRef(true);
	const needsRefresh = useRef(false);
	const currentYear = useRef(year);
	currentYear.current = year;

	const saved = snapshot?.key === year ? snapshot.data : undefined;
	const local = draft?.key === year ? draft.album : undefined;
	const album = local ?? saved?.year;
	const dirty = !!local;
	const blocked = !!write || (reading === year && !!year);
	const uploads = useAlbumUploads(editable ? target : undefined, blocked, () => {
		needsRefresh.current = true;
		tasks.reload();
	});
	const busy = blocked || uploads.active;
	const loadYear = useCallback(
		async (key: string, beforeCommit?: () => void) => {
			if (!target || !key) return;
			activeRead.current?.abort();
			const read = new AbortController();
			activeRead.current = read;
			setYearError(undefined);
			setReading(key);
			try {
				const data = await getAlbumYear(target, key, read.signal);
				if (!read.signal.aborted) {
					beforeCommit?.();
					setSnapshot({ key, data });
				}
			} catch (error) {
				if (read.signal.aborted) return;
				if (!isTemporaryReadFailure(error)) {
					setSnapshot(undefined);
					setDraft(undefined);
					setDialogOpen(false);
				}
				setYearError({ key, message: apiErrorKey(error) ?? 'error.generic' });
			} finally {
				if (activeRead.current === read) {
					activeRead.current = undefined;
					setReading('');
				}
			}
		},
		[target]
	);

	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	useEffect(() => {
		setDraft(undefined);
		setSelected([]);
		setDialog(null);
		setDialogOpen(false);
		setConflict(false);
		setWriteError('');
		void loadYear(year);
		return () => {
			activeRead.current?.abort();
			activeRead.current = undefined;
		};
	}, [year, loadYear]);

	const task = tasks.data?.[0];
	const processing = !!tasks.data?.some(({ status }) => status === 'queued' || status === 'running');
	useEffect(() => {
		if (processing) needsRefresh.current = true;
		if (processing && !tasks.loading) {
			const timer = window.setTimeout(tasks.reload, 3000);
			return () => window.clearTimeout(timer);
		}
		if (
			!processing &&
			!tasks.loading &&
			tasks.data &&
			!dirty &&
			!busy &&
			!dialog &&
			!confirming &&
			needsRefresh.current
		) {
			needsRefresh.current = false;
			index.reload();
			void loadYear(year);
		}
	}, [
		processing,
		tasks.loading,
		tasks.data,
		tasks.reload,
		dirty,
		busy,
		dialog,
		confirming,
		index.reload,
		loadYear,
		year
	]);

	const dialogChanged =
		dialog?.kind === 'photo'
			? (['title', 'description', 'alt', 'publication', 'location'] as const).some(
					(field) => (dialog.values[field] ?? '') !== (dialog.photo[field] ?? '')
				)
			: dialog?.kind === 'settings' &&
				((dialog.values.title ?? '') !== (album?.title ?? '') ||
					(dialog.values.cover ?? '') !== (album ? validAlbumCover(album) : ''));
	useUnsavedGuard(
		dirty || (dialogOpen && !!dialogChanged) || !!write || uploads.active,
		(from, to) =>
			from.pathname === to.pathname && selectedYear(years, new URLSearchParams(to.search)) === year
	);

	async function runWrite(kind: AlbumWrite, act: () => Promise<void>) {
		if (!editable || writing.current || activeRead.current) return;
		writing.current = true;
		setWrite(kind);
		setWriteError('');
		try {
			await act();
		} catch (error) {
			if (mounted.current) {
				const key = apiErrorKey(error) ?? 'error.generic';
				if (key === 'error.conflict' && currentYear.current === year) setConflict(true);
				else setWriteError(t(key));
			}
		} finally {
			writing.current = false;
			if (mounted.current) setWrite(null);
		}
	}

	function updateAlbum(next: AlbumYear) {
		if (editable && !busy) setDraft({ key: year, album: next });
	}

	function openDialog(next: AlbumDialog) {
		setDialog(next);
		setDialogOpen(true);
	}

	async function closeDialog() {
		if (dialogChanged && !(await confirmDialog(discardDraftOptions()))) return;
		setDialogOpen(false);
	}

	function applyDialog() {
		if (!dialog || !album || busy || !editable) return;
		if (dialogChanged)
			updateAlbum(
				dialog.kind === 'settings'
					? { ...album, ...dialog.values }
					: {
							...album,
							photos: album.photos.map((photo) =>
								photo.filename === dialog.photo.filename ? { ...photo, ...dialog.values } : photo
							)
						}
			);
		setDialogOpen(false);
	}

	function move(filename: string, to: number) {
		if (!album) return;
		const photos = [...album.photos];
		const from = photos.findIndex((photo) => photo.filename === filename);
		if (from < 0 || from === to || to < 0 || to >= photos.length) return;
		photos.splice(to, 0, ...photos.splice(from, 1));
		updateAlbum({ ...album, photos });
	}

	function save() {
		if (!target || !saved || !local || conflict) return;
		void runWrite('save', async () => {
			const data = await putAlbumYear(
				target,
				year,
				local.photos.map(({ uuid, filename, title, description, alt, publication, location }) => ({
					...(publication && { publication }),
					...(location !== undefined && { location }),
					...(uuid && { uuid }),
					filename,
					title: title ?? '',
					description: description ?? '',
					alt: alt ?? ''
				})),
				saved.digest,
				local.title ?? '',
				validAlbumCover(local)
			);
			if (mounted.current && currentYear.current === year) {
				setSnapshot({ key: year, data });
				setDraft(undefined);
				setConflict(false);
				feedback.success(t('albums.saved'));
			}
		});
	}

	function resolveConflict(keepDraft: boolean) {
		if (!target) return;
		void runWrite('merge', async () => {
			const data = await getAlbumYear(target, year);
			if (!mounted.current || currentYear.current !== year) return;
			if (keepDraft && local && saved)
				setDraft({ key: year, album: mergeAlbumDraft(saved.year, local, data.year) });
			else setDraft(undefined);
			setSnapshot({ key: year, data });
			setConflict(false);
		});
	}

	function confirmRemoval(photo: AlbumPhotoEntry, mode: PhotoRemoval) {
		if (!saved || !target || dirty || !editable || busy || conflict || confirming) return;
		setConfirming(true);
		void confirmDialog({
			afterClose: () => setConfirming(false),
			title: t(mode === 'detach' ? 'albums.detach' : 'albums.deletePhoto'),
			content: (
				<>
					<p className="version-text">{photo.title || photo.filename}</p>
					<p>{t(mode === 'detach' ? 'albums.detachConfirm' : 'albums.deleteConfirm')}</p>
				</>
			),
			okText: t(mode === 'detach' ? 'albums.detach' : 'albums.deletePhoto'),
			okButtonProps: { danger: mode === 'delete' },
			cancelText: t('common.cancel'),
			onOk: () =>
				runWrite('remove', async () => {
					if (!mounted.current || currentYear.current !== year) return;
					await deleteAlbumPhoto(target, year, photo.uuid ?? photo.filename, saved.digest, mode);
					if (!mounted.current || currentYear.current !== year) return;
					index.reload();
					await loadYear(year, captureEdit);
					feedback.success(t(mode === 'detach' ? 'albums.detached' : 'albums.deleted'));
				})
		});
	}

	const query = search.trim().toLocaleLowerCase();
	const captureRows = useTableRowMotion(photoTable, query, year);

	function updateSearch(value: string, event?: Event) {
		setSelected([]);
		captureRows(value.slice(0, 150).trim().toLocaleLowerCase(), event);
		setParams({ q: value || null }, event !== undefined);
	}

	const photos = album?.photos.filter((photo) => galleryMatches(photo, filters, query)) ?? [];
	const visibleKeys = new Set(photos.map((p) => p.uuid ?? p.filename));
	const activeSelection = selected.filter((key) => visibleKeys.has(String(key)));
	const cover = album ? validAlbumCover(album) || album.photos[0]?.filename : undefined;
	// Photos with a recorded position are plotted on the map above the list.
	const located = photos.filter(
		(photo) => photo.gps?.latitude !== undefined && photo.gps?.longitude !== undefined
	).length;
	const openPhoto = (photo: AlbumPhotoEntry, origin?: ModalMotionOrigin) =>
		openDialog({
			kind: 'photo',
			photo,
			origin,
			values: {
				title: photo.title,
				description: photo.description,
				alt: photo.alt,
				publication: photo.publication,
				location: photo.location
			}
		});
	const yearMotion = useAnchoredPickerMotion();
	const controls = (
		<div className="album-toolbar">
			<ContentImpactAction
				target={target}
				resource="albums"
				pendingChanges={dirty || busy || processing || conflict}
			/>
			{years.length > 0 && (
				<Select<string>
					{...yearMotion}
					className="album-year-picker"
					aria-label={t('albums.year')}
					value={year}
					options={years.map((item) => ({ label: item, value: item }))}
					disabled={!!write || uploads.active}
					showSearch={{ optionFilterProp: 'label' }}
					onChange={(value) => setParams({ year: value })}
				/>
			)}
			{album && album.photos.length > 0 && (
				<Input
					className="album-search"
					prefix={<Icon name="search" size={16} />}
					aria-label={t('albums.search')}
					placeholder={t('albums.search')}
					allowClear
					value={search}
					maxLength={150}
					onChange={(event) => updateSearch(event.target.value, event.nativeEvent)}
				/>
			)}
			{album && album.photos.length > 0 && (
				<GalleryFiltersButton photos={album.photos} filters={filters} change={changeFilters} />
			)}
			{editable && album && activeSelection.length > 0 && (
				<BatchPhotos
					disabled={busy}
					selected={activeSelection}
					apply={(patch) => {
						const ids = new Set(activeSelection);
						updateAlbum({
							...album,
							photos: album.photos.map((photo) =>
								ids.has(photo.uuid ?? photo.filename) ? { ...photo, ...patch } : photo
							)
						});
						setSelected([]);
					}}
				/>
			)}
			{album && (
				<span className="album-count">{t('albums.photoCount', { count: album.photos.length })}</span>
			)}
		</div>
	);
	const actions =
		editable && target ? (
			<div className="control-group">
				{!processing && task?.status !== 'failed' && (
					<Button
						disabled={busy || dirty}
						onClick={() =>
							void runWrite('retry', async () => {
								await processAlbums(target);
								if (mounted.current) {
									needsRefresh.current = true;
									tasks.reload();
								}
							})
						}
					>
						{t('gallery.rebuild')}
					</Button>
				)}
				<Upload
					accept="image/jpeg,image/png,image/webp"
					multiple
					showUploadList={false}
					disabled={busy}
					beforeUpload={(file, files) => {
						if (file === files[0]) uploads.add(files);
						return Upload.LIST_IGNORE;
					}}
				>
					<Button
						title={t('albums.drop')}
						type={dirty ? 'default' : 'primary'}
						icon={<Icon name="upload" size={16} />}
						disabled={busy}
					>
						{t('albums.upload')}
					</Button>
				</Upload>
				{album && (
					<Button
						disabled={busy}
						onClick={() =>
							openDialog({
								kind: 'settings',
								values: { title: album.title ?? '', cover: validAlbumCover(album) }
							})
						}
					>
						{t('albums.settings')}
					</Button>
				)}
				{dirty && (
					<Button type="primary" loading={write === 'save'} disabled={busy || conflict} onClick={save}>
						{t('common.save')}
					</Button>
				)}
			</div>
		) : undefined;
	const header = usePageHeader({ content: controls, actions });
	const error = index.error ?? (yearError?.key === year ? yearError.message : null);

	return (
		<div className="page-stack album-workspace" {...uploads.dropHandlers}>
			{!header && (
				<div className="album-toolbar album-toolbar--local">
					{controls}
					{actions}
				</div>
			)}
			{writeError && (
				<Alert
					type="error"
					showIcon
					title={writeError}
					closable={{ onClose: () => setWriteError('') }}
				/>
			)}
			{uploads.panel}
			{tasks.error && (
				<Alert
					type="warning"
					showIcon
					title={t('albums.taskReadFailed')}
					action={<RetryButton onClick={tasks.reload} />}
				/>
			)}
			{processing && <Alert type="info" showIcon title={t('albums.processing')} />}
			{!processing && task?.status === 'failed' && (
				<Alert
					type="error"
					showIcon
					title={t('albums.taskFailed')}
					description={task.failure?.message}
					action={
						editable && (
							<RetryButton
								loading={write === 'retry'}
								disabled={busy}
								onClick={() => {
									if (target)
										void runWrite('retry', async () => {
											await processAlbums(target);
											if (mounted.current) {
												needsRefresh.current = true;
												tasks.reload();
											}
										});
								}}
							/>
						)
					}
				/>
			)}
			{conflict && (
				<Alert
					type="warning"
					showIcon
					title={t('posts.conflictTitle')}
					description={t('albums.conflictBody')}
					action={
						<div className="control-group">
							{dirty && (
								<Button size="small" disabled={busy} onClick={() => resolveConflict(true)}>
									{t('albums.keepDraft')}
								</Button>
							)}
							<Button size="small" disabled={busy} onClick={() => resolveConflict(false)}>
								{t(dirty ? 'posts.discardLocal' : 'common.refresh')}
							</Button>
						</div>
					}
				/>
			)}
			{error && (
				<Alert
					type="error"
					showIcon
					title={t(error)}
					description={(index.error ? index.data : saved) && t('common.staleData')}
					action={<RetryButton onClick={() => (index.error ? index.reload() : void loadYear(year))} />}
				/>
			)}
			{(!index.data || (year && !album)) && !error && (
				<PageLoading spec="page" label={t('common.loading')} />
			)}
			{index.data && !year && (
				<Empty
					image={Empty.PRESENTED_IMAGE_SIMPLE}
					description={t(editable ? 'albums.noAlbumsEditable' : 'albums.noAlbums')}
				/>
			)}
			{album && target && (
				<>
					{album.photos.length === 0 ? (
						<Empty
							image={Empty.PRESENTED_IMAGE_SIMPLE}
							description={t(editable ? 'albums.empty' : 'albums.noPhotos')}
						/>
					) : photos.length === 0 ? (
						<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('albums.noResults')}>
							<Button
								onClick={() =>
									setParams({ q: null, month: null, camera: null, lens: null, place: null })
								}
							>
								{t('albums.clearSearch')}
							</Button>
						</Empty>
					) : (
						<>
							{located > 0 && <AlbumMap photos={photos} onSelect={openPhoto} />}
							<AlbumPhotos
								selected={activeSelection}
								onSelect={setSelected}
								tableRef={photoTable}
								target={target}
								photos={photos}
								order={album.photos}
								cover={cover}
								savedCover={album.cover}
								editable={editable}
								busy={busy}
								dirty={dirty || conflict}
								onOpen={openPhoto}
								onCover={(filename) => updateAlbum({ ...album, cover: filename })}
								onMove={move}
								onRemove={confirmRemoval}
							/>
						</>
					)}
					{dialog && (
						<AlbumDialogs
							dialog={dialog}
							open={dialogOpen}
							target={target}
							album={album}
							editable={editable}
							busy={busy}
							onChange={setDialog}
							onApply={applyDialog}
							onClose={closeDialog}
							afterClose={() => setDialog(null)}
						/>
					)}
				</>
			)}
		</div>
	);
}
