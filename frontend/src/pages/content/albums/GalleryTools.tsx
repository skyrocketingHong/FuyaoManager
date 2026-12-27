import { useState, type Key } from 'react';
import { Button, Form, Input, Modal, Popover, Select, Space } from 'antd';
import { t } from '../../../lib/i18n';
import type { AlbumPhotoEntry as Photo } from '../../../lib/api/management';
import { photoCamera, photoDate } from './albumPhoto';

export type Visibility = Pick<Photo, 'publication' | 'location'>;
export function PublicationFields({
	value,
	onChange,
	disabled
}: {
	value: Visibility;
	onChange: (patch: Visibility) => void;
	disabled: boolean;
}) {
	return (
		<>
			<label className="field">
				<span className="field-label">{t('gallery.privacy')}</span>
				<Select
					aria-label={t('gallery.privacy')}
					value={value.publication}
					placeholder={t('gallery.keep')}
					disabled={disabled}
					options={(['clean', 'location', 'precise', 'hidden'] as const).map((mode) => ({
						value: mode,
						label: t(`gallery.${mode}`)
					}))}
					onChange={(publication) => onChange({ publication })}
				/>
			</label>
			<label className="field">
				<span className="field-label">{t('gallery.place')}</span>
				<Input
					maxLength={160}
					value={value.location ?? ''}
					disabled={disabled}
					onChange={(e) => onChange({ location: e.target.value })}
				/>
			</label>
			<p className="album-count" style={{ whiteSpace: 'normal' }}>
				{t('gallery.warning')}
			</p>
		</>
	);
}

const dimensions = {
	month: (p: Photo) => photoDate(p).slice(0, 7),
	camera: photoCamera,
	lens: (p: Photo) => p.lensModel,
	place: (p: Photo) => p.location
};
export type GalleryFilters = Partial<Record<keyof typeof dimensions, string>>;
const keys = Object.keys(dimensions) as Array<keyof typeof dimensions>;
export function galleryMatches(p: Photo, filters: GalleryFilters, query: string) {
	return (
		keys.every((k) => !filters[k] || dimensions[k](p) === filters[k]) &&
		(!query ||
			[
				p.filename,
				p.title,
				p.description,
				p.alt,
				p.location,
				p.make,
				p.model,
				p.lensModel,
				p.date
			].some((field) => field?.toLocaleLowerCase().includes(query)))
	);
}
export function GalleryFiltersButton({
	photos,
	filters,
	change
}: {
	photos: Photo[];
	filters: GalleryFilters;
	change: (filters: GalleryFilters) => void;
}) {
	return (
		<Popover
			trigger="click"
			placement="bottom"
			content={
				<Space vertical style={{ width: 'min(280px,72vw)' }}>
					{keys.map((k) => {
						const items = [
							...new Set(photos.map(dimensions[k]).filter((s): s is string => !!s))
						].sort();
						return (
							<Select
								key={k}
								allowClear
								showSearch={{ optionFilterProp: 'label' }}
								style={{ width: '100%' }}
								aria-label={t(`gallery.${k}`)}
								placeholder={t(`gallery.${k}`)}
								options={items.map((value) => ({ value, label: value }))}
								value={filters[k]}
								onChange={(value) => change({ ...filters, [k]: value })}
							/>
						);
					})}
					<Button onClick={() => change({})}>{t('gallery.refresh')}</Button>
				</Space>
			}
		>
			<Button type={Object.values(filters).some(Boolean) ? 'primary' : 'default'}>
				{t('gallery.filters')}
			</Button>
		</Popover>
	);
}

export function BatchPhotos({
	selected,
	apply,
	disabled
}: {
	selected: Key[];
	apply: (changes: Visibility & Pick<Photo, 'description'>) => void;
	disabled: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [patch, setPatch] = useState<Visibility & Pick<Photo, 'description'>>({});
	const title = t('gallery.batch', { count: selected.length });
	return (
		<>
			<Button
				disabled={disabled}
				onClick={() => {
					setPatch({});
					setOpen(true);
				}}
			>
				{title}
			</Button>
			<Modal
				title={title}
				open={open}
				onCancel={() => setOpen(false)}
				okText={t('albums.apply')}
				okButtonProps={{ disabled: disabled || !Object.keys(patch).length }}
				onOk={() => {
					apply(patch);
					setOpen(false);
				}}
			>
				<Form layout="vertical" component="div">
					<PublicationFields
						value={patch}
						disabled={disabled}
						onChange={(value) => setPatch({ ...patch, ...value })}
					/>
					<Form.Item label={t('albums.fieldDescription')}>
						<Input.TextArea
							placeholder={t('gallery.keep')}
							value={patch.description}
							onChange={(e) => setPatch({ ...patch, description: e.target.value })}
						/>
					</Form.Item>
				</Form>
			</Modal>
		</>
	);
}
