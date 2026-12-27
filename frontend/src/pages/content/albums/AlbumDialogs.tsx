import { PublicationFields, type Visibility } from './GalleryTools';
import IntegrationLink from '../../../components/IntegrationLink';
import {
	useAnchoredModalMotion,
	type ModalMotionOrigin
} from '../../../components/useAnchoredModalMotion';
import { Input, Modal, Select } from 'antd';
import { AlbumThumbnail } from './AlbumThumbnail';
import { AiAction } from 'manager-ui/buttons';
import { describePhoto } from '../../../lib/api/content';
import { cameraFacts, photoId } from './albumPhoto';
import type { ChangeEvent } from 'react';
import type { ContentTarget } from '../../../lib/api/content';
import type { AlbumPhotoEntry, AlbumYear } from '../../../lib/api/management';
import { t } from '../../../lib/i18n/index';

const sharedPhotoParts = [['.album-thumbnail', '.album-photo-detail > .album-thumbnail']] as const;
const fadingPhotoParts = '.ant-modal-header, .ant-modal-close, .ant-modal-footer, .album-dialog-fields';

export type PhotoFields = Visibility & Pick<AlbumPhotoEntry, 'title' | 'description' | 'alt'>;
export type AlbumFields = Pick<AlbumYear, 'title' | 'cover'>;
export type AlbumDialog =
	| { kind: 'photo'; photo: AlbumPhotoEntry; values: PhotoFields; origin?: ModalMotionOrigin }
	| { kind: 'settings'; values: AlbumFields };

export default function AlbumDialogs({
	dialog,
	open,
	target,
	album,
	editable,
	busy,
	onChange,
	onApply,
	onClose,
	afterClose
}: {
	dialog: AlbumDialog;
	open: boolean;
	target: ContentTarget;
	album: AlbumYear;
	editable: boolean;
	busy: boolean;
	onChange: (dialog: AlbumDialog) => void;
	onApply: () => void;
	onClose: () => void;
	afterClose: () => void;
}) {
	const photoMotion = useAnchoredModalMotion(
		open,
		dialog.kind === 'photo' ? dialog.origin : undefined,
		sharedPhotoParts,
		fadingPhotoParts
	);
	if (dialog.kind === 'settings') {
		const { title, cover } = dialog.values;
		return (
			<Modal
				open={open}
				afterClose={afterClose}
				title={t('albums.settings')}
				onCancel={onClose}
				onOk={onApply}
				okText={t('albums.apply')}
				okButtonProps={{ disabled: !editable || busy }}
			>
				<div className="album-dialog-fields">
					<label className="field">
						<span className="field-label">{t('albums.albumTitle')}</span>
						<Input
							value={title ?? ''}
							placeholder={String(album.year)}
							disabled={!editable || busy}
							onChange={(event) =>
								onChange({ ...dialog, values: { ...dialog.values, title: event.target.value } })
							}
						/>
					</label>
					<label className="field">
						<span className="field-label">{t('albums.coverPlaceholder')}</span>
						<Select
							aria-label={t('albums.coverPlaceholder')}
							value={cover || undefined}
							placeholder={t('albums.automaticCover')}
							allowClear
							showSearch={{ optionFilterProp: 'label' }}
							disabled={!editable || busy || album.photos.length === 0}
							options={album.photos.map((photo) => ({
								label: photo.title || photo.filename,
								value: photo.filename
							}))}
							onChange={(value) =>
								onChange({ ...dialog, values: { ...dialog.values, cover: value ?? '' } })
							}
						/>
					</label>
				</div>
			</Modal>
		);
	}

	const { photo, values } = dialog;
	const facts = cameraFacts(photo);
	const preview = dialog.origin?.surface?.querySelector<HTMLImageElement>('.album-thumbnail img');
	const previewSrc =
		preview?.complete && preview.naturalWidth > 0 ? preview.currentSrc || preview.src : undefined;
	const fields = ['title', 'description', 'alt'] as const;
	const labels = {
		title: 'albums.fieldTitle',
		description: 'albums.fieldDescription',
		alt: 'albums.fieldAlt'
	} as const;
	return (
		<Modal
			{...photoMotion}
			afterClose={afterClose}
			title={editable ? t('albums.editTitle') : t('albums.photoDetails')}
			width={720}
			onCancel={onClose}
			onOk={onApply}
			okText={t('albums.apply')}
			okButtonProps={{ disabled: busy }}
			footer={editable ? undefined : null}
		>
			<div className="album-photo-detail">
				<AlbumThumbnail target={target} photo={photo} size="detail" previewSrc={previewSrc} eager />
				<div className="album-dialog-fields">
					<div className="album-file-facts">
						<span>
							{t('albums.id')} <span className="version-text">{photoId(photo)}</span>
						</span>
						<span className="version-text">{photo.path}</span>
						{photo.date && <time dateTime={photo.date}>{photo.date}</time>}
						{(photo.colorProfile || photo.colorSpace) && (
							<span>
								{t('gallery.profile')} {photo.colorProfile || photo.colorSpace}
							</span>
						)}
						{photo.width && photo.height && (
							<span>
								{photo.width} × {photo.height}
							</span>
						)}
					</div>
					{facts.length > 0 && (
						<dl className="album-photo-properties">
							{facts.map((fact) => (
								<div key={fact.label}>
									<dt>{t(`albums.fact.${fact.label}`)}</dt>
									<dd
										className={
											fact.label === 'camera' || fact.label === 'lens' ? undefined : 'album-reading'
										}
									>
										{fact.value}
									</dd>
								</div>
							))}
						</dl>
					)}
					{editable && (
						<AiAction
							label={t('ai.describePhoto')}
							title={
								<span className="control-group">
									{t('ai.describeTitle')}
									<IntegrationLink service="ai" />
								</span>
							}
							disabled={busy}
							run={async () => {
								const draft = await describePhoto(String(album.year), photo.uuid ?? photo.filename);
								onChange({
									...dialog,
									values: {
										...values,
										title: draft.title || values.title,
										description: draft.description || values.description,
										alt: draft.alt || values.alt
									}
								});
							}}
						/>
					)}
					{editable && (
						<PublicationFields
							value={values}
							disabled={busy}
							onChange={(patch) => onChange({ ...dialog, values: { ...values, ...patch } })}
						/>
					)}
					{editable ? (
						fields.map((field) => {
							const control = {
								value: values[field] ?? '',
								disabled: busy,
								onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
									onChange({ ...dialog, values: { ...values, [field]: event.target.value } })
							};
							return (
								<label className="field" key={field}>
									<span className="field-label">{t(labels[field])}</span>
									{field === 'title' ? (
										<Input {...control} />
									) : (
										<Input.TextArea
											rows={3}
											classNames={{ textarea: 'auto-grow-field' }}
											{...control}
										/>
									)}
								</label>
							);
						})
					) : (
						<dl className="album-photo-properties">
							{fields
								.filter((field) => values[field]?.trim())
								.map((field) => (
									<div key={field}>
										<dt>{t(labels[field])}</dt>
										<dd>{values[field]}</dd>
									</div>
								))}
						</dl>
					)}
				</div>
			</div>
		</Modal>
	);
}
