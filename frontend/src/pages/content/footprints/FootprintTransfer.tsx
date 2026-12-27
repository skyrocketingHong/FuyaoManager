import { useMemo, useRef, useState } from 'react';
import { Alert, Button, Input, Modal, Select, Space } from 'antd';
import { DataTable } from 'manager-ui/tables';
import type { FootprintsDoc } from '../../../lib/api/management';
import { t } from '../../../lib/i18n';
import { discardDraftOptions, useConfirmDialog } from '../../../lib/ui/confirmation';
import {
	exportLocations, maxFileBytes, parseLocations, previewLocations, type Datum, type ImportRow
} from './footprintExchange';

interface Props {
	current: FootprintsDoc;
	disabled: boolean;
	onDirty: (dirty: boolean) => void;
	onClose: () => void;
	onApply: (draft: FootprintsDoc) => void;
}

export default function FootprintTransfer({ current, disabled, onDirty, onClose, onApply }: Props) {
	const [rows, setRows] = useState<ImportRow[]>([]);
	const [datum, setDatum] = useState<Datum>();
	const [error, setError] = useState(false);
	const [busy, setBusy] = useState(false);
	const file = useRef<HTMLInputElement>(null);
	const confirm = useConfirmDialog();
	const preview = useMemo(() => datum && rows.length ? previewLocations(current, rows, datum) : null, [current, rows, datum]);
	const owners = new Map(current.cities.map((city) => [city.id, city.name.zh]));
	for (const row of rows) if (row.type === 'city' && row.id) owners.set(row.id, row.name.zh);
	const parentOptions = [...owners].map(([value, name]) => ({ value, label: name + ' · ' + value }));
	const parentRows = new Set(rows.map((row) => row.parentRow));
	const stats = { added: 0, updated: 0, skipped: 0, conflict: 0 };
	for (const change of preview?.changes ?? []) stats[change.status]++;
	const blocked = disabled || busy || !preview || preview.tooLarge || !!stats.conflict || !(stats.added + stats.updated);

	async function read(source: File) {
		if (busy || disabled || (rows.length && !await confirm(discardDraftOptions()))) return;
		setBusy(true);
		setError(false);
		setRows([]);
		setDatum(undefined);
		onDirty(false);
		try {
			if (source.size > maxFileBytes) throw new Error('Input exceeds the server limit');
			const text = await source.text();
			// A navigation or loss of edit access unmounts the file input. Never
			// mark the next scope dirty on an old file-read callback.
			if (!file.current) return;
			const data = parseLocations(text);
			if (!data.length) throw new Error('Empty file');
			setRows(data);
			onDirty(true);
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	}

	function download() {
		try {
			const href = URL.createObjectURL(new Blob([exportLocations(current.cities)], { type: 'application/yaml' }));
			const link = document.createElement('a');
			link.href = href;
			link.download = 'footprints.yaml';
			link.click();
			window.setTimeout(() => URL.revokeObjectURL(href), 1000);
		} catch {
			setError(true);
		}
	}

	function update(index: number, patch: Partial<ImportRow>) {
		setRows((list) => list.map((row, i) => i === index ? { ...row, ...patch } : row));
	}

	return <Modal open title={t('footprints.io')} width={1024} okText={t('footprints.apply')}
		okButtonProps={{ disabled: blocked }} cancelText={t('common.cancel')} closable={!busy}
		cancelButtonProps={{ disabled: busy }}
		onCancel={async () => { if (!busy && (!rows.length || await confirm(discardDraftOptions()))) onClose(); }}
		onOk={() => { if (preview && !blocked) onApply(preview.updated); }}>
		<p>{t('footprints.ioHint')}</p>
		<Space wrap>
			<input ref={file} hidden type="file" accept=".json,.yaml,.yml" aria-label={t('footprints.file')}
				onChange={(event) => {
					const source = event.target.files?.[0];
					event.target.value = '';
					if (source) void read(source);
				}} />
			<Button loading={busy} onClick={() => file.current?.click()}>{t('footprints.file')}</Button>
			<Button disabled={!current.cities.length} onClick={download}>{t('footprints.export')}</Button>
			{rows.length > 0 && <Select aria-label={t('footprints.datum')} placeholder={t('footprints.datum')}
				style={{ width: '15rem' }} value={datum} onChange={setDatum}
				options={['GCJ-02','WGS-84'].map((value) => ({ value, label: value }))} />}
		</Space>
		{error && <Alert type="error" showIcon title={t('footprints.badFile')} />}
		{rows.length > 0 && <>
			<p>{t('footprints.ioFix')}</p>
			{preview && <Alert type={stats.conflict || preview.tooLarge ? 'warning' : 'info'}
				title={t('footprints.ioSummary', stats)} description={preview.tooLarge && t('footprints.tooLarge')} />}
			<DataTable dataSource={rows.map((row, index) => ({ ...row, index }))} rowKey="index" manualSorting
				scroll={{ x: 870 }} pagination={{ pageSize: 10, showSizeChanger: false }}
				columns={[
					{ key: 'id', title: t('footprints.fieldId'), width: 145, render: (_, row) =>
						<Input value={row.id} aria-label={t('footprints.fieldId')} onChange={(e) => update(row.index, { id: e.target.value.trim() })} /> },
					{ key: 'names', title: t('footprints.fieldNameZh') + ' / ' + t('footprints.fieldNameEn'), width: 185,
						render: (_, row) => (['zh', 'en'] as const).map((lang) => <Input key={lang}
							aria-label={t(lang === 'zh' ? 'footprints.fieldNameZh' : 'footprints.fieldNameEn')}
							value={row.name[lang]} onChange={(e) => update(row.index, { name: { ...row.name, [lang]: e.target.value } })} />) },
					{ key: 'type', title: t('footprints.kind'), width: 185, render: (_, row) => <>
						<Select style={{ width: '100%' }} aria-label={t('footprints.kind')} value={row.type}
							disabled={row.parentRow != null || parentRows.has(row.index)}
							options={(['city','spot'] as const).map((value) => ({ value, label: t(`footprints.${value}`) }))}
							onChange={(type) => update(row.index, { type })} />
						{row.type === 'spot' && <Select style={{ width: '100%' }} placeholder={t('footprints.parent')} aria-label={t('footprints.parent')}
							value={row.parentRow == null ? row.parent || undefined : rows[row.parentRow].id || undefined}
							disabled={row.parentRow != null} options={parentOptions}
							onChange={(parent) => update(row.index, { parent })} />}
					</> },
					{ key: 'date', title: t('footprints.visitDate'), width: 165, render: (_, row) => <>
						{row.visitDate}<br /><code>{row.coordinates.lng}, {row.coordinates.lat}</code>
					</> },
					{ key: 'status', title: t('footprints.io'), render: (_, row) => {
						const change = preview?.changes[row.index];
						return change ? t(`footprints.${change.status === 'conflict' ? change.issue : change.status}`) : '—';
					} }
				]} />
		</>}
	</Modal>;
}
