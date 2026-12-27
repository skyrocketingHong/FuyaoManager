import { newRequestId } from '../../../lib/api/delivery';
import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, DatePicker, Empty, Form, Input, Modal, Select, Space } from 'antd';
import dayjs from 'dayjs';
import type { ContentTarget } from '../../../lib/api/content';
import {
	getAlbums,
	getAlbumYear,
	listPosts,
	type TravelRecord,
	type FootprintCity
} from '../../../lib/api/management';
import { i18nSnapshot, t } from '../../../lib/i18n';
import { useConfirmDialog, discardDraftOptions } from '../../../lib/ui/confirmation';

type Choice = { value: string; label: string; date?: string };
type Props = {
	target: ContentTarget;
	cities: FootprintCity[];
	trips: TravelRecord[];
	disabled: boolean;
	onChange: (trips: TravelRecord[]) => void;
	onDirty: (dirty: boolean) => void;
};

function orderedChoices(selected: string[], options: Choice[]) {
	const byId = new Map(options.map((item) => [item.value, item]));
	return [
		...selected.map((value) => byId.get(value) ?? { value, label: t('trip.missing') }),
		...options.filter((item) => !selected.includes(item.value))
	];
}

export default function TravelEditor({ target, cities, trips, disabled, onChange, onDirty }: Props) {
	const [open, setOpen] = useState(false);
	const [item, setItem] = useState<TravelRecord>();
	const [photos, setPhotos] = useState<Choice[]>([]);
	const [posts, setPosts] = useState<Choice[]>([]);
	const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
	const [inRange, setInRange] = useState(false);
	const confirm = useConfirmDialog();
	const lang = i18nSnapshot().locale === 'zh-CN' ? 'zh' : 'en';
	const places = cities
		.flatMap((city) => [city, ...(city.places ?? [])])
		.flatMap((p) => (p.uuid ? [{ value: p.uuid, label: p.name[lang] }] : []));
	useEffect(() => {
		if (!open) return;
		const abort = new AbortController();
		const signal = abort.signal;
		setStatus('loading');
		setPhotos([]);
		setPosts([]);
		async function load() {
			const { index } = await getAlbums(target, signal);
			const pictures: Choice[] = [];
			for (const year of index.years) {
				const result = await getAlbumYear(target, String(year), signal);
				if (signal.aborted) return;
				for (const p of result.year.photos) {
					if (!p.uuid || p.publication === 'hidden') continue;
					const date = p.date?.slice(0, 10);
					pictures.push({
						value: p.uuid,
						label: [date, p.title || p.filename].filter(Boolean).join(' · '),
						date
					});
				}
			}
			setPhotos(pictures);
			const links: Choice[] = [];
			for (let page = 1; !signal.aborted; page++) {
				const result = await listPosts(target, '', page, 20);
				if (signal.aborted) return;
				for (const p of result.posts) if (p.id && !p.draft) links.push({ value: p.id, label: p.title });
				if (!result.posts.length || page * 20 >= result.total) break;
			}
			setPosts(links);
			setStatus('ready');
		}
		void load().catch(() => {
			if (!signal.aborted) setStatus('error');
		});
		return () => abort.abort();
	}, [open, target]);

	function edit(record?: TravelRecord) {
		const today = dayjs().format('YYYY-MM-DD');
		setInRange(false);
		setItem(
			record ?? {
				id: newRequestId(),
				title: { zh: '', en: '' },
				start: today,
				end: today,
				published: false,
				places: [],
				photos: [],
				posts: []
			}
		);
	}
	const dirty =
		!!item && JSON.stringify(item) !== JSON.stringify(trips.find((trip) => trip.id === item.id));
	useEffect(() => {
		onDirty(dirty);
		return () => onDirty(false);
	}, [dirty, onDirty]);
	async function close() {
		if (dirty && !(await confirm(discardDraftOptions()))) return;
		setItem(undefined);
		setOpen(false);
	}
	function references(key: 'places' | 'photos' | 'posts', options: Choice[]) {
		if (!item) return;
		const selected = item[key];
		function set(values: string[]) {
			if (!item) return;
			setItem({
				...item,
				[key]: values,
				...(key === 'photos' && item.cover && !values.includes(item.cover) ? { cover: undefined } : {})
			});
		}
		const choices = orderedChoices(selected, options);
		return (
			<Form.Item label={t(`trip.${key}`)}>
				<Select
					mode="multiple"
					showSearch={{ optionFilterProp: 'label' }}
					loading={status === 'loading' && key !== 'places'}
					value={selected}
					options={choices}
					onChange={set}
					maxTagCount={2}
				/>
				{key !== 'posts' && selected.length > 1 && (
					<ol>
						{selected.map((id, i) => (
							<li key={id}>
								{choices[i].label}{' '}
								<Button
									size="small"
									disabled={!i}
									onClick={() => {
										const values = [...selected];
										values.splice(i, 1);
										values.splice(i - 1, 0, id);
										set(values);
									}}
								>
									{t('trip.up')}
								</Button>
							</li>
						))}
					</ol>
				)}
			</Form.Item>
		);
	}
	const valid =
		item &&
		item.title.zh.trim() &&
		item.title.en.trim() &&
		item.start &&
		item.end &&
		item.start <= item.end;
	return (
		<>
			<Button disabled={disabled} onClick={() => setOpen(true)}>
				{t('trip.manage')}
			</Button>
			<Modal
				title={t('trip.manage')}
				open={open}
				width={640}
				onCancel={() => void close()}
				footer={
					item ? (
						<Space>
							<Button
								onClick={async () => {
									if (!dirty || (await confirm(discardDraftOptions()))) setItem(undefined);
								}}
							>
								{t('common.cancel')}
							</Button>
							<Button
								disabled={!valid || disabled}
								type="primary"
								onClick={() => {
									onChange(
										[...trips.filter((x) => x.id !== item.id), item].sort((a, b) =>
											b.start.localeCompare(a.start)
										)
									);
									setItem(undefined);
								}}
							>
								{t('trip.apply')}
							</Button>
						</Space>
					) : null
				}
			>
				{status === 'error' && <Alert type="warning" title={t('trip.readFailed')} />}
				{!item ? (
					<div className="page-stack">
						<Button onClick={() => edit()}>{t('trip.new')}</Button>
						{!trips.length && <Empty />}
						{trips.map((x) => (
							<Space wrap key={x.id}>
								<Button onClick={() => edit(x)}>{x.title[lang]}</Button>
								{x.start} – {x.end} · {t(x.published ? 'trip.public' : 'trip.draft')}
								<Button
									danger
									onClick={async () => {
										if (
											await confirm({
												title: t('trip.remove'),
												content: x.title[lang],
												okButtonProps: { danger: true }
											})
										)
											onChange(trips.filter((v) => v.id !== x.id));
									}}
								>
									{t('trip.remove')}
								</Button>
							</Space>
						))}
					</div>
				) : (
					<Form layout="vertical" component="div">
						<Form.Item label={t('trip.title')} required>
							<Space.Compact block>
								{(['zh', 'en'] as const).map((l) => (
									<Input
										key={l}
										placeholder={t(`trip.${l}`)}
										aria-label={t(`trip.${l}`)}
										value={item.title[l]}
										onChange={(e) =>
											setItem({ ...item, title: { ...item.title, [l]: e.target.value } })
										}
									/>
								))}
							</Space.Compact>
						</Form.Item>
						<Form.Item label={t('trip.period')}>
							<DatePicker.RangePicker
								allowClear={false}
								value={[dayjs(item.start), dayjs(item.end)]}
								onChange={(_, dates) => setItem({ ...item, start: dates[0], end: dates[1] })}
							/>
						</Form.Item>
						<Form.Item label={t('trip.description')}>
							<Input.TextArea
								value={item.description}
								onChange={(e) => setItem({ ...item, description: e.target.value })}
							/>
						</Form.Item>
						{references('places', places)}
						<Checkbox checked={inRange} onChange={(e) => setInRange(e.target.checked)}>
							{t('trip.filter')}
						</Checkbox>
						{references(
							'photos',
							photos.filter(
								(p) =>
									!inRange ||
									item.photos.includes(p.value) ||
									(p.date && p.date >= item.start && p.date <= item.end)
							)
						)}
						<Form.Item label={t('trip.cover')}>
							<Select
								allowClear
								options={photos.filter((p) => item.photos.includes(p.value))}
								value={item.cover}
								onChange={(cover) => setItem({ ...item, cover })}
							/>
						</Form.Item>
						{references('posts', posts)}
						<Checkbox
							checked={item.published}
							onChange={(e) => setItem({ ...item, published: e.target.checked })}
						>
							{t('trip.publish')}
						</Checkbox>
					</Form>
				)}
			</Modal>
		</>
	);
}
