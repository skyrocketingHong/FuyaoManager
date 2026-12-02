/**
 * FootprintsPage: the site's footprint points (cities and their places) as
 * one validated document. Cities and places share one set of fields, so they
 * read as a tree table: a city row opens onto its place rows, and each row
 * edits through the shared dialog with plain coordinate inputs plus an
 * optional AMap picker (the site's own browser key); the picker reports
 * key/whitelist problems accurately instead of pretending the map works.
 * Stored coordinates are GCJ-02 — exactly what the theme's AMap view
 * consumes, so no conversion happens anywhere.
 */
import ContentImpactAction from '../ContentImpactAction';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Key } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Dropdown, Empty, type TableProps, type TableRef } from 'antd';
import { RetryButton } from '../../../components/ActionButton';
import { useContentScope } from '../../../components/ContentScopeProvider';
import Icon from '../../../components/icons/Icon';
import PageLoading from '../../../components/PageLoading';
import { usePageHeader } from '../../../components/PageHeader';
import { TablePanel } from '../../../components/Panel';
import DataTable, { compareTableValues, tableScrollContent } from '../../../components/DataTable';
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
type CityNode = {
	kind: 'city';
	key: string;
	entry: FootprintCity;
	cityIndex: number;
	children: PlaceNode[];
};
type PlaceNode = {
	kind: 'place';
	key: string;
	entry: FootprintPlace;
	cityIndex: number;
	placeIndex: number;
};
type FootprintNode = CityNode | PlaceNode;

const cityKey = (entry: Entry) => `city:${entry.uuid ?? entry.id}`;

function entryName(entry: Entry) {
	return (i18nSnapshot().locale === 'zh-CN' ? entry.name.zh : entry.name.en) || entry.name.zh || entry.name.en || entry.id;
}

function entryDate(entry: Entry) {
	return entry.visitDate.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
}

function toTree(cities: FootprintCity[]): CityNode[] {
	return cities.map((entry, cityIndex): CityNode => ({
		kind: 'city',
		key: cityKey(entry),
		entry,
		cityIndex,
		children: (entry.places ?? []).map((place, placeIndex): PlaceNode => ({
			kind: 'place',
			key: `place:${place.uuid ?? place.id}`,
			entry: place,
			cityIndex,
			placeIndex
		}))
	}));
}

export default function FootprintsPage() {
	const { siteId } = useParams<{ siteId: string }>();
	const scope = useContentScope();
	const target = scope.target;
	const navigate = useNavigate();
	const confirmDialog = useConfirmDialog(scope.key);
	const feedback = useFeedback();
	const [site, setSite] = useState<Site | null>(null);
	// The site's browser key for independent places; the console proxy adds
	// the platform's stored security code, so only the key is read here.
	const [amapKey, setAMapKey] = useState<string>();
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const [writeError, setWriteError] = useState<MessageKey | null>(null);
	const [expandedKeys, setExpandedKeys] = useState<Key[]>([]);
	const [edit, setEdit] = useState<Edit | null>(null);
	const [editOpen, setEditOpen] = useState(false);
	const [editDirty, setEditDirty] = useState(false);
	const epoch = useRef(0);
	const tableRef = useRef<TableRef>(null);
	const editor = useMemo(() => new EditableDoc<{ cities: FootprintCity[] }>(), [scope.key]);
	const state = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
	const dirty = editor.isDirty();
	const document = state.draft ?? state.baseline;
	const cities = document?.cities ?? [];
	const tree = useMemo(() => toTree(cities), [cities]);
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
		setAMapKey(undefined);
		setExpandedKeys([]);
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
				setAMapKey(config.services?.amap?.browserKey ?? '');
			}).catch(() => {});
		}
		void load();
		return () => {
			epoch.current++;
			active = false;
		};
	}, [scope.key, load]);

	// Every city opens once its rows exist; later collapses are the user's.
	const openedOnce = useRef(false);
	useEffect(() => {
		if (!openedOnce.current && cities.length) {
			openedOnce.current = true;
			setExpandedKeys(cities.map(cityKey));
		}
	}, [cities]);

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

	function newId(kind: Entry['type']) {
		const used = new Set(cities.flatMap((city) => [city.id, ...(city.places ?? []).map((place) => place.id)]));
		let number = 1;
		while (used.has(`${kind}-${number}`)) number++;
		return `${kind}-${number}`;
	}

	function addCity() {
		const visitDate = Temporal.Now.plainDateISO('UTC').toString().replaceAll('-', '');
		openEditor({
			record: {
				id: newId('city'),
				type: 'city',
				name: { zh: '', en: '' },
				visitDate,
				coordinates: { lng: 116.407526, lat: 39.90403 },
				places: []
			},
			cityIndex: cities.length,
			creating: true
		});
	}

	function addPlace(cityIndex: number) {
		const city = cities[cityIndex];
		if (!city) return;
		openEditor({
			record: {
				id: newId('spot'),
				type: 'spot',
				name: { zh: '', en: '' },
				visitDate: city.visitDate,
				coordinates: city.coordinates
			},
			cityIndex,
			placeIndex: city.places?.length ?? 0,
			creating: true
		});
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
		// The edited row must be on screen: open its city when it was collapsed.
		const parent = record.type === 'city' ? { ...record, ...fields } : cities[cityIndex];
		if (parent) setExpandedKeys((keys) => keys.includes(cityKey(parent)) ? keys : [...keys, cityKey(parent)]);
		setEditDirty(false);
		setEditOpen(false);
	}

	async function closeEditor() {
		if (editDirty && !(await confirmDialog(discardDraftOptions()))) return;
		setEditDirty(false);
		setEditOpen(false);
	}

	function remove(record: Entry, cityIndex: number, placeIndex?: number) {
		void confirmDialog({
			title: t('footprints.removeEntry', { name: entryName(record) }),
			content: t(placeIndex === undefined ? 'footprints.removeCityConfirm' : 'footprints.removePlaceConfirm'),
			okText: t('common.remove'),
			cancelText: t('common.cancel'),
			okButtonProps: { danger: true },
			onOk: () => editor.mutate(({ cities: current }) => {
				if (placeIndex === undefined) return { cities: current.filter((_, i) => i !== cityIndex) };
				const parent = current[cityIndex];
				return { cities: replaceAt(current, cityIndex, {
					...parent,
					places: parent.places?.filter((_, i) => placeIndex !== i)
				}) };
			}),
			afterClose: () => {
				if (window.document.activeElement === window.document.body) {
					tableScrollContent(tableRef.current)?.focus({ preventScroll: true });
				}
			}
		});
	}

	function rowActions(node: FootprintNode) {
		if (!editable) return null;
		const { entry, cityIndex } = node;
		const city = node.kind === 'city';
		const items = [
			{
				key: 'edit',
				label: t(city ? 'footprints.editCity' : 'footprints.editPlace'),
				disabled: editBlocked,
				onClick: () => openEditor(city
					? { record: entry as FootprintCity, cityIndex, creating: false }
					: { record: entry as FootprintPlace, cityIndex, placeIndex: node.placeIndex, creating: false })
			},
			...(city ? [{
				key: 'add-place',
				label: t('footprints.addPlace'),
				disabled: editBlocked,
				onClick: () => addPlace(cityIndex)
			}] : []),
			{ type: 'divider' as const },
			{
				key: 'remove',
				label: t(city ? 'footprints.removeCity' : 'footprints.removePlace'),
				danger: true,
				disabled: editBlocked,
				onClick: () => remove(entry, cityIndex, city ? undefined : node.placeIndex)
			}
		];
		return (
			<Dropdown menu={{ items }} trigger={['click']} placement="bottomRight" disabled={editBlocked}>
				<Button
					type="text"
					className="footprint-row-actions"
					aria-haspopup="menu"
					aria-label={t('footprints.entryActions', { name: entryName(entry) })}
					icon={<Icon name="ellipsis" size={16} />}
				/>
			</Dropdown>
		);
	}

	function text(value: string | undefined) {
		return <span className={value ? 'cell-text' : 'cell-empty'}>{value || '—'}</span>;
	}

	const columns: NonNullable<TableProps<FootprintNode>['columns']> = [
		{
			key: 'name-zh',
			title: t('footprints.fieldNameZh'),
			sorter: (a, b) => compareTableValues(a.entry.name.zh, b.entry.name.zh),
			render: (_, node) => (
				<span className="footprint-identity">
					{text(node.entry.name.zh)}
					<code className="footprint-cell-id">{node.entry.id}</code>
				</span>
			)
		},
		{
			key: 'name-en',
			title: t('footprints.fieldNameEn'),
			sorter: (a, b) => compareTableValues(a.entry.name.en, b.entry.name.en),
			render: (_, node) => text(node.entry.name.en)
		},
		{
			key: 'date',
			title: t('footprints.visitDate'),
			width: 132,
			sorter: (a, b) => compareTableValues(a.entry.visitDate, b.entry.visitDate),
			render: (_, node) => <time dateTime={entryDate(node.entry)}>{entryDate(node.entry)}</time>
		},
		{
			key: 'coordinates',
			title: t('footprints.coordinates'),
			width: 200,
			render: (_, node) => (
				<code className="footprint-coordinates">{node.entry.coordinates.lng}, {node.entry.coordinates.lat}</code>
			)
		},
		{
			key: 'description',
			title: t('footprints.description'),
			render: (_, node) => text(node.entry.description)
		},
		...(editable ? [{
			key: 'actions',
			title: t('admin.actions'),
			width: 72,
			align: 'end' as const,
			className: 'friends-actions-cell',
			render: (_: unknown, node: FootprintNode) => rowActions(node)
		}] : [])
	];

	const actions = (
		<div className="control-group">
			<ContentImpactAction target={target} resource="footprints" pendingChanges={dirty || editDirty || state.saving || state.conflict} />
			{editable && document && (
				<>
					<Button type={dirty ? 'default' : 'primary'} disabled={editBlocked} onClick={addCity}
						icon={<Icon name="plus" size={16} />}>{t('footprints.addCity')}</Button>
					<Button type={dirty ? 'primary' : 'default'} loading={state.saving} disabled={!dirty || state.conflict} onClick={() => void save()}>
						{t('common.save')}
					</Button>
				</>
			)}
		</div>
	);
	const header = usePageHeader({ actions });

	return (
		<div className="page-stack footprints-workspace">
			{!header && actions && <div className="control-group">{actions}</div>}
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
			{document && !cities.length && (
				<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('footprints.empty')} />
			)}
			{document && cities.length > 0 && (
				<TablePanel className="footprints-table">
					<DataTable<FootprintNode>
						tableRef={tableRef}
						scrollLabel={t('nav.footprints')}
						rowKey={(node) => node.key}
						dataSource={tree}
						columns={columns}
						scroll={{ x: 860 }}
						pagination={false}
						expandable={{
							expandedRowKeys: expandedKeys,
							onExpandedRowsChange: (keys) => setExpandedKeys([...keys]),
							indentSize: 20
						}}
						rowClassName={(node) => (node.kind === 'city' ? 'footprint-city-row' : 'footprint-place-row')}
					/>
				</TablePanel>
			)}
			{edit && <FootprintEditorDialog
				open={editOpen}
				record={edit.record}
				title={t(edit.creating ? (edit.record.type === 'city' ? 'footprints.addCity' : 'footprints.addPlace') :
					(edit.record.type === 'city' ? 'footprints.editCity' : 'footprints.editPlace'))}
				mapKey={scope.amap ? scope.amap.browserKey ?? '' : amapKey ?? ''}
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
