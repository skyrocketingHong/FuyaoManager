/**
 * FootprintsPage: the site's footprint points (cities and their places) as
 * one validated document. Editing uses plain coordinate inputs plus an
 * optional AMap picker (the site's own browser key); the picker reports
 * key/whitelist problems accurately instead of pretending the map works.
 * Stored coordinates are GCJ-02 — exactly what the theme's AMap view
 * consumes, so no conversion happens anywhere.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Descriptions, Empty, Listy, Select } from 'antd';
import { RetryButton } from '../../../components/ActionButton';
import { useContentScope } from '../../../components/ContentScopeProvider';
import Icon from '../../../components/icons/Icon';
import PageLoading from '../../../components/PageLoading';
import { usePageHeader } from '../../../components/PageHeader';
import { Panel } from '../../../components/Panel';
import {
	getFootprints, getSite, getSiteConfig, putFootprints,
	type FootprintCity, type FootprintPlace, type Site
} from '../../../lib/api/management';
import { EditableDoc, replaceAt } from '../../../lib/editing/EditableDoc';
import { useUnsavedGuard } from '../../../lib/editing/useUnsavedGuard';
import { i18nSnapshot, t, type MessageKey } from '../../../lib/i18n/index';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { isTemporaryReadFailure } from '../../../lib/api/client';
import { Temporal } from '../../../lib/time/temporal';
import { discardDraftOptions, useConfirmDialog } from '../../../lib/ui/confirmation';
import { useFeedback } from '../../../lib/ui/feedback';
import FootprintEditorDialog from './FootprintEditorDialog';

type Entry = FootprintCity | FootprintPlace;
type EntryFields = Pick<Entry, 'id' | 'name' | 'visitDate' | 'coordinates' | 'description'>;
type Edit = {
	record: Entry;
	cityIndex: number;
	placeIndex?: number;
	creating: boolean;
};

function entryName(entry: Entry) {
	return (i18nSnapshot().locale === 'zh-CN' ? entry.name.zh : entry.name.en) || entry.name.zh || entry.name.en || entry.id;
}

function entryDate(entry: Entry) {
	return entry.visitDate.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
}

export default function FootprintsPage() {
	const { siteId } = useParams<{ siteId: string }>();
	const scope = useContentScope();
	const target = scope.target;
	const navigate = useNavigate();
	const confirmDialog = useConfirmDialog(scope.key);
	const feedback = useFeedback();
	const [site, setSite] = useState<Site | null>(null);
	const [amap, setAMap] = useState<{ key: string; serviceHost: string }>();
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const [writeError, setWriteError] = useState<MessageKey | null>(null);
	const [cityIndex, setCityIndex] = useState(0);
	const [edit, setEdit] = useState<Edit | null>(null);
	const [editOpen, setEditOpen] = useState(false);
	const [editDirty, setEditDirty] = useState(false);
	const epoch = useRef(0);
	const heading = useRef<HTMLSpanElement>(null);
	const editor = useMemo(() => new EditableDoc<{ cities: FootprintCity[] }>(), [scope.key]);
	const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
	const dirty = editor.isDirty();
	const document = state.draft ?? state.baseline;
	const cities = document?.cities ?? [];
	const selectedIndex = Math.max(0, Math.min(cityIndex, cities.length - 1));
	const city = cities[selectedIndex];
	const editable = scope.canEdit ?? (site?.role === 'owner' || site?.role === 'editor');
	const editBlocked = state.saving || state.conflict;
	useUnsavedGuard(dirty || editDirty || state.saving);

	const load = useCallback(async () => {
		if (!target || editor.getSnapshot().saving) return;
		const request = ++epoch.current;
		setErrorKey(null);
		editor.markLoading();
		try {
			const result = await getFootprints(target);
			if (request === epoch.current) editor.load(result.footprints, result.digest, true);
		} catch (error) {
			if (request !== epoch.current) return;
			const keepDocument = isTemporaryReadFailure(error);
			editor.rejectLoad(keepDocument);
			if (!keepDocument) {
				setEdit(null);
				setEditOpen(false);
				setEditDirty(false);
			}
			const key = apiErrorKey(error);
			if (key === 'error.unauthenticated') navigate('/login');
			else setErrorKey(key ?? 'error.generic');
		}
	}, [editor, navigate, target]);

	useEffect(() => {
		setSite(null);
		setAMap(undefined);
		setCityIndex(0);
		setEdit(null);
		setEditOpen(false);
		setEditDirty(false);
		setWriteError(null);
		let active = true;
		if (siteId && scope.canEdit === undefined) {
			void getSite(siteId).then((site) => { if (active) setSite(site); }).catch(() => {});
		}
		if (siteId && !scope.amap) {
			void getSiteConfig(siteId).then(({ config }) => {
				if (!active) return;
				setAMap({
					key: config.services?.amap?.browserKey ?? '',
					serviceHost: config.services?.amap?.serviceHost ?? ''
				});
			}).catch(() => {});
		}
		void load();
		return () => {
			epoch.current++;
			active = false;
		};
	}, [scope.key, load]);

	async function save() {
		const { loading, saving } = editor.getSnapshot();
		if (!target || saving || loading || !editor.isDirty()) return;
		const snapshot = editor.beginSave();
		if (!snapshot) return;
		const request = epoch.current;
		setWriteError(null);
		try {
			const result = await putFootprints(target, snapshot, state.etag);
			if (request !== epoch.current) return;
			editor.resolveSave(result.footprints, result.digest);
			feedback.success(t('footprints.saved'));
		} catch (error) {
			if (request !== epoch.current) return;
			const key = apiErrorKey(error);
			editor.rejectSave(key === 'error.conflict');
			if (key !== 'error.conflict') setWriteError(key ?? 'error.generic');
		}
	}

	// Conflict sync adopts the server baseline + ETag and keeps the draft.
	async function syncAfterConflict() {
		if (!target) return;
		const request = epoch.current;
		try {
			const result = await getFootprints(target);
			if (request !== epoch.current) return;
			editor.syncAfterConflict(result.footprints, result.digest);
			setWriteError(null);
			feedback.info(t('posts.conflictSynced'));
		} catch (error) {
			if (request === epoch.current) setWriteError(apiErrorKey(error) ?? 'error.generic');
		}
	}

	function openEditor(next: Edit) {
		setEdit(next);
		setEditDirty(false);
		setEditOpen(true);
	}

	function addEntry(kind: Entry['type']) {
		const id = kind + '-' + crypto.randomUUID().slice(0, 12);
		const name = { zh: '', en: '' };
		if (kind === 'city') {
			const visitDate = Temporal.Now.plainDateISO('UTC').toString().replaceAll('-', '');
			openEditor({
				record: { id, type: 'city', name, visitDate, coordinates: { lng: 116.407526, lat: 39.90403 }, places: [] },
				cityIndex: cities.length,
				creating: true
			});
		} else if (city) {
			openEditor({
				record: { id, type: 'spot', name, visitDate: city.visitDate, coordinates: city.coordinates },
				cityIndex: selectedIndex,
				placeIndex: city.places?.length ?? 0,
				creating: true
			});
		}
	}

	function apply(fields: EntryFields) {
		if (!edit || !editable) return;
		const { cityIndex, placeIndex, creating, record } = edit;
		editor.mutate(({ cities: current }) => {
			if (record.type === 'city') {
				const next = { ...record, ...fields };
				return { cities: creating ? [...current, next] : replaceAt(current, cityIndex, next) };
			}
			const parent = current[cityIndex];
			if (!parent || placeIndex === undefined) return { cities: current };
			const places = parent.places ?? [];
			const next = { ...record, ...fields };
			return { cities: replaceAt(current, cityIndex, {
				...parent,
				places: creating ? [...places, next] : replaceAt(places, placeIndex, next)
			}) };
		});
		setCityIndex(cityIndex);
		setEditDirty(false);
		setEditOpen(false);
	}

	async function closeEditor() {
		if (editDirty && !(await confirmDialog(discardDraftOptions()))) return;
		setEditDirty(false);
		setEditOpen(false);
	}

	function remove(record: Entry, placeIndex?: number) {
		void confirmDialog({
			title: t('footprints.removeEntry', { name: entryName(record) }),
			content: t(placeIndex === undefined ? 'footprints.removeCityConfirm' : 'footprints.removePlaceConfirm'),
			okText: t('common.remove'),
			cancelText: t('common.cancel'),
			okButtonProps: { danger: true },
			onOk: () => editor.mutate(({ cities: current }) => {
				if (placeIndex === undefined) return { cities: current.filter((_, i) => i !== selectedIndex) };
				const parent = current[selectedIndex];
				return { cities: replaceAt(current, selectedIndex, {
					...parent,
					places: parent.places?.filter((_, i) => placeIndex !== i)
				}) };
			}),
			afterClose: () => {
				if (window.document.activeElement === window.document.body) heading.current?.focus();
			}
		});
	}

	const addCity = editable && document ? (
		<Button type={dirty ? 'default' : 'primary'} disabled={editBlocked} onClick={() => addEntry('city')}
			icon={<Icon name="plus" size={16} />}>{t('footprints.addCity')}</Button>
	) : null;
	const actions = editable && document ? (
		<div className="control-group">
			{addCity}
			<Button type={dirty ? 'primary' : 'default'} loading={state.saving} disabled={!dirty || state.conflict} onClick={() => void save()}>
				{t('common.save')}
			</Button>
		</div>
	) : null;
	const picker = cities.length ? (
		<Select
			className="footprint-city-select"
			aria-label={t('footprints.city')}
			showSearch={{ optionFilterProp: 'label' }}
			value={selectedIndex}
			options={cities.map((entry, index) => ({ value: index, label: entryName(entry) }))}
			onChange={setCityIndex}
		/>
	) : null;
	const header = usePageHeader({ content: picker, actions });

	return (
		<div className="page-stack footprints-workspace">
			{!header && <div className="control-group">{picker}{actions}</div>}
			{errorKey && (
				<Alert type="error" showIcon title={t(errorKey)} description={document && t('common.staleData')}
					action={<RetryButton onClick={load} disabled={state.saving} />} />
			)}
			{writeError && <Alert type="error" showIcon title={t(writeError)} />}
			{state.conflict && (
				<Alert
					type="warning"
					showIcon
					title={t('posts.conflictTitle')}
					description={t('posts.conflictBody')}
					action={<div className="control-group">
						<Button onClick={() => void syncAfterConflict()}>{t('posts.conflictAction')}</Button>
						<Button danger onClick={async () => {
							if (await confirmDialog(discardDraftOptions())) editor.discardLocal();
						}}>{t('posts.discardLocal')}</Button>
					</div>}
				/>
			)}
			{!document && !errorKey && <PageLoading />}
			{document && !city && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('footprints.empty')} />}
			{city && (
				<>
					<Panel
						title={<span ref={heading} tabIndex={-1}>{entryName(city)}</span>}
						actions={editable && <>
							<Button disabled={editBlocked} onClick={() => openEditor({ record: city, cityIndex: selectedIndex, creating: false })}>{t('posts.edit')}</Button>
							<Button danger disabled={editBlocked} onClick={() => remove(city)}>{t('common.remove')}</Button>
						</>}
					>
						<Descriptions size="small" column={{ xs: 1, sm: 2, md: 3 }} items={[
							{ key: 'zh', label: t('footprints.fieldNameZh'), children: city.name.zh },
							{ key: 'en', label: t('footprints.fieldNameEn'), children: city.name.en },
							{ key: 'date', label: t('footprints.visitDate'), children: <time dateTime={entryDate(city)}>{entryDate(city)}</time> },
							{ key: 'id', label: t('footprints.fieldId'), children: <code>{city.id}</code> },
							{ key: 'lng', label: t('footprints.longitude'), children: <code>{city.coordinates.lng}</code> },
							{ key: 'lat', label: t('footprints.latitude'), children: <code>{city.coordinates.lat}</code> },
							...(city.description ? [{ key: 'notes', label: t('footprints.description'), span: 'filled' as const, children: city.description }] : [])
						]} />
					</Panel>
					<Panel title={t('footprints.places')} actions={editable && (
						<Button disabled={editBlocked} icon={<Icon name="plus" size={16} />} onClick={() => addEntry('spot')}>{t('footprints.addPlace')}</Button>
					)}>
						{!city.places?.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('footprints.emptyPlaces')} /> : (
							<div role="list" aria-label={t('footprints.places')}>
								<Listy items={city.places} rowKey="id" rowHoverable={false} itemRender={(place, index) => (
									<div className="footprint-place" role="listitem">
										<div className="footprint-place-facts">
											<strong>{entryName(place)}</strong>
											<code>{place.id}</code>
											<time dateTime={entryDate(place)}>{entryDate(place)}</time>
											<code>{place.coordinates.lng}, {place.coordinates.lat}</code>
											{place.description && <span>{place.description}</span>}
										</div>
										{editable && <div className="control-group">
											<Button disabled={editBlocked} onClick={() => openEditor({ record: place, cityIndex: selectedIndex, placeIndex: index, creating: false })}>{t('posts.edit')}</Button>
											<Button danger disabled={editBlocked} onClick={() => remove(place, index)}>{t('common.remove')}</Button>
										</div>}
									</div>
								)} />
							</div>
						)}
					</Panel>
				</>
			)}
			{edit && <FootprintEditorDialog
				open={editOpen}
				record={edit.record}
				title={t(edit.creating ? (edit.record.type === 'city' ? 'footprints.addCity' : 'footprints.addPlace') :
					(edit.record.type === 'city' ? 'footprints.editCity' : 'footprints.editPlace'))}
				mapKey={scope.amap ? scope.amap.browserKey ?? '' : amap?.key ?? ''}
				mapServiceHost={scope.amap ? scope.amap.serviceHost ?? '' : amap?.serviceHost ?? ''}
				hasDuplicateId={(id) => cities.some((entry, index) =>
					((edit.record.type !== 'city' || edit.creating || index !== edit.cityIndex) && entry.id === id) ||
					entry.places?.some((place, placeIndex) =>
						(edit.creating || index !== edit.cityIndex || placeIndex !== edit.placeIndex) && place.id === id)
				)}
				onApply={apply}
				onDirty={setEditDirty}
				onClose={closeEditor}
				afterClose={() => setEdit(null)}
			/>}
		</div>
	);
}
