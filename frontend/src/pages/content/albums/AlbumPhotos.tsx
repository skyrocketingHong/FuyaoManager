/**
 * The album as one list: each photo a row with its thumbnail, title and
 * ID, when it was taken, what took it and how it was exposed, and where.
 * The photo cell opens the photo; the leading handle and the row menu
 * change the order; cover, detach and delete sit in the row menu.
 */
import { useMemo, useState, type Key, type RefObject } from 'react';
import { Checkbox, type MenuProps, type TableRef } from 'antd';
import { ReorderFeedback, ReorderHandle, useReorder } from 'manager-ui/buttons';
import { TablePanel } from 'manager-ui/cards';
import { AnchoredMenu } from 'manager-ui/forms';
import { StatusTag } from 'manager-ui/indicators';
import { DataTable, compareTableValues } from 'manager-ui/tables';
import Icon from '../../../components/icons/Icon';
import type { ModalMotionOrigin } from '../../../components/useAnchoredModalMotion';
import type { ContentTarget } from '../../../lib/api/content';
import type { AlbumPhotoEntry } from '../../../lib/api/management';
import { t } from '../../../lib/i18n/index';
import { AlbumLightbox, AlbumLightboxTrigger } from './AlbumLightbox';
import { cameraFacts, formatPhotoCoordinates, photoCamera, photoId } from './albumPhoto';

export type PhotoRemoval = 'detach' | 'delete';

interface AlbumPhotosProps {
	selected?: Key[];
	onSelect?: (keys: Key[]) => void;
	tableRef: RefObject<TableRef | null>;
	target: ContentTarget;
	photos: AlbumPhotoEntry[];
	/** The full order of the album; dragging is offered only while the list shows it unsorted and unfiltered. */
	order: readonly AlbumPhotoEntry[];
	cover?: string;
	savedCover?: string;
	editable: boolean;
	busy: boolean;
	dirty: boolean;
	onOpen: (photo: AlbumPhotoEntry, origin: ModalMotionOrigin) => void;
	onCover: (filename: string) => void;
	onMove: (filename: string, position: number) => void;
	onRemove: (photo: AlbumPhotoEntry, mode: PhotoRemoval) => void;
}

export default function AlbumPhotos({
	selected,
	onSelect,
	tableRef,
	target,
	photos,
	order,
	cover,
	savedCover,
	editable,
	busy,
	dirty,
	onOpen,
	onCover,
	onMove,
	onRemove
}: AlbumPhotosProps) {
	const [openActions, setOpenActions] = useState<string>();
	const [sort, setSort] = useState<{
		compare: (a: AlbumPhotoEntry, b: AlbumPhotoEntry) => number;
		direction: number;
	}>();
	const viewerPhotos = useMemo(
		() => (sort ? [...photos].sort((a, b) => sort.direction * sort.compare(a, b)) : photos),
		[photos, sort]
	);
	const canDrag = editable && !busy && !sort && photos.length === order.length && order.length > 1;
	const reorder = useReorder(canDrag, (from, to) => {
		const item = order[from];
		if (item) onMove(item.filename, to);
	});

	const positions = new Map(order.map((photo, i) => [photo.filename, i]));
	const name = (photo: AlbumPhotoEntry) => photo.title || photo.filename;

	function actions(photo: AlbumPhotoEntry) {
		if (!editable) return null;
		const position = positions.get(photo.filename) ?? -1;
		const items: MenuProps['items'] = [
			{
				key: 'cover',
				label: t('albums.setCover'),
				disabled: savedCover === photo.filename,
				onClick: () => onCover(photo.filename)
			},
			{
				key: 'order',
				label: t('albums.changeOrder'),
				disabled: order.length < 2,
				children:
					openActions === photo.filename
						? order.map((item, index) => ({
								key: 'position-' + item.filename,
								label: t('albums.moveToPosition', { position: index + 1 }),
								disabled: position === index,
								onClick: () => onMove(photo.filename, index)
							}))
						: []
			},
			{ type: 'divider' },
			{
				key: 'detach',
				label: t('albums.detach'),
				disabled: dirty,
				onClick: () => onRemove(photo, 'detach')
			},
			{
				key: 'delete',
				label: t('albums.deletePhoto'),
				danger: true,
				disabled: dirty,
				onClick: () => onRemove(photo, 'delete')
			}
		];
		const open = openActions === photo.filename;
		return (
			<AnchoredMenu
				menu={{ items, triggerSubMenuAction: 'click' }}
				placement="bottomRight"
				disabled={busy}
				open={open && !busy}
				onOpenChange={(next) =>
					setOpenActions((current) =>
						next ? photo.filename : current === photo.filename ? undefined : current
					)
				}
				button={{
					type: 'text',
					className: 'album-icon-action',
					icon: <Icon name="ellipsis" size={16} />,
					'aria-label': t('albums.photoActions', { photo: name(photo) })
				}}
			/>
		);
	}

	const checks = new Set(selected);
	const table = (
		<TablePanel contentRef={reorder.listRef}>
			<DataTable<AlbumPhotoEntry>
				scrollLabel={t('nav.albums')}
				className="albums-table"
				tableRef={tableRef}
				rowKey={(photo) => photo.uuid ?? photo.filename}
				dataSource={photos}
				scroll={{ x: 920 }}
				rowClassName={canDrag ? 'reorder-item' : undefined}
				onChange={(_, __, sorter) => {
					const active = Array.isArray(sorter) ? sorter[0] : sorter;
					const compare = active?.column?.sorter;
					setSort(
						active?.order && typeof compare === 'function'
							? { compare, direction: active.order === 'ascend' ? 1 : -1 }
							: undefined
					);
				}}
				pagination={false}
				columns={[
					...(editable && order.length > 1
						? [
								{
									key: 'reorder',
									title: <span className="sr-only">{t('albums.changeOrder')}</span>,
									width: 56,
									fixed: 'start' as const,
									render: (_: unknown, photo: AlbumPhotoEntry) =>
										canDrag && (
											<ReorderHandle
												reorder={reorder}
												name={name(photo)}
												index={positions.get(photo.filename)!}
												total={order.length}
											/>
										)
								}
							]
						: []),
					...(editable && onSelect
						? [
								{
									key: 'selected',
									width: 44,
									title: (
										<Checkbox
											aria-label={t('gallery.all')}
											disabled={busy}
											checked={checks.size === photos.length && photos.length > 0}
											indeterminate={checks.size > 0 && checks.size < photos.length}
											onChange={(e) =>
												onSelect(e.target.checked ? photos.map((p) => p.uuid ?? p.filename) : [])
											}
										/>
									),
									render: (_: unknown, p: AlbumPhotoEntry) => {
										const id = p.uuid ?? p.filename;
										return (
											<Checkbox
												aria-label={t('gallery.select', { photo: name(p) })}
												checked={checks.has(id)}
												disabled={busy}
												onChange={(e) =>
													onSelect(
														e.target.checked ? [...checks, id] : [...checks].filter((k) => k !== id)
													)
												}
											/>
										);
									}
								}
							]
						: []),
					{
						title: t('albums.photoColumn'),
						sorter: (a, b) => compareTableValues(name(a), name(b)),
						render: (_, photo) => (
							<div className="album-row-photo">
								<AlbumLightboxTrigger target={target} photo={photo} />
								<button
									type="button"
									className="album-row-details"
									onClick={(event) => {
										const pointer =
											'pointerType' in event.nativeEvent ? event.nativeEvent.pointerType : undefined;
										onOpen(photo, {
											trigger: event.currentTarget,
											surface:
												event.currentTarget.closest<HTMLElement>('.album-row-photo') ?? undefined,
											input:
												event.detail === 0
													? 'keyboard'
													: pointer && pointer !== 'mouse'
														? 'touch'
														: 'mouse'
										});
									}}
									aria-label={t('albums.openPhoto', { photo: name(photo) })}
								>
									<span className="album-photo-label">
										<span className="album-photo-title">{photo.title || photo.filename}</span>
										<span className="album-photo-meta">
											<span className="version-text">{photoId(photo)}</span>
											{photo.publication && (
												<StatusTag kind="info">{t(`gallery.${photo.publication}`)}</StatusTag>
											)}
											{!photo.variants?.length && (
												<StatusTag kind="info">{t('gallery.noVariants')}</StatusTag>
											)}
											{photo.filename === cover && (
												<StatusTag kind="info">{t('albums.coverTag')}</StatusTag>
											)}
										</span>
									</span>
								</button>
							</div>
						)
					},
					{
						title: t('albums.dateColumn'),
						dataIndex: 'date',
						width: 120,
						render: (date?: string) => date?.slice(0, 10) || '—'
					},
					{
						title: t('albums.cameraColumn'),
						sorter: (a, b) => compareTableValues(photoCamera(a), photoCamera(b)),
						width: 200,
						render: (_, photo) => <span className="cell-text">{photoCamera(photo) || '—'}</span>
					},
					{
						title: t('albums.settingsColumn'),
						width: 220,
						render: (_, photo) => {
							const settings = cameraFacts(photo).filter(({ label }) =>
								['aperture', 'exposure', 'iso', 'focal'].includes(label)
							);
							return settings.length ? (
								<div className="album-reading">
									{settings.map(({ label, value }) => (
										<div key={label}>{value}</div>
									))}
								</div>
							) : (
								<span className="cell-empty">—</span>
							);
						}
					},
					{
						title: t('albums.positionColumn'),
						width: 150,
						render: (_, photo) => {
							const coordinates = formatPhotoCoordinates(photo);
							if (!coordinates) return <span className="cell-empty">—</span>;
							const [latitude, longitude] = coordinates;
							return (
								<div className="album-reading">
									<div>{latitude}</div>
									<div>{longitude}</div>
								</div>
							);
						}
					},
					...(editable
						? [
								{
									title: t('admin.actions'),
									key: 'actions',
									width: 72,
									align: 'end' as const,
									render: (_: unknown, photo: AlbumPhotoEntry) => actions(photo)
								}
							]
						: [])
				]}
			/>
			{canDrag && <ReorderFeedback reorder={reorder} />}
		</TablePanel>
	);
	return (
		<AlbumLightbox photos={viewerPhotos} target={target}>
			{table}
		</AlbumLightbox>
	);
}
