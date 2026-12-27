import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Input, Select, Switch } from 'antd';
import { Panel } from 'manager-ui/cards';
import { ActionButton, RetryButton } from 'manager-ui/buttons';
import { PageLoading } from 'manager-ui/indicators';
import { paymentDocument, type Payment } from '../../../../lib/api/payments';
import { ApiError } from '../../../../lib/api/client';
import { apiErrorKey } from '../../../../lib/i18n/errors';
import { t, type MessageKey } from '../../../../lib/i18n';
import { useFeedback } from '../../../../lib/ui/feedback';
import { discardDraftOptions, useConfirmDialog } from '../../../../lib/ui/confirmation';

type Draft = { key: number; row: Payment };

// Keep this document's ETag and dirty state independent of the site and social forms.
export function usePaymentSettings(siteId: string | undefined, active: boolean) {
	const [rows, setRows] = useState<Draft[]>([]);
	const [digest, setDigest] = useState('');
	const [dirty, setDirty] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<MessageKey | null>(null);
	const [reload, setReload] = useState(0);
	const key = useRef(0);
	const generation = useRef(0);
	const feedback = useFeedback();
	const confirm = useConfirmDialog(siteId);

	useEffect(() => {
		setRows([]);
		setDigest('');
		setDirty(false);
		setSaving(false);
		setError(null);
		return () => { generation.current++; };
	}, [siteId]);

	useEffect(() => {
		if (!active || !siteId || digest || error) return;
		let live = true;
		void paymentDocument(siteId).then(doc => {
			if (!live) return;
			setRows(doc.payments.map(row => ({ key: ++key.current, row })));
			setDigest(doc.digest);
			setError(null);
		}, err => {
			if (live) setError(apiErrorKey(err) ?? 'error.generic');
		});
		return () => { live = false; };
	}, [siteId, active, digest, reload, error]);

	async function save() {
		if (!siteId || !active || !digest || !dirty || saving) return;
		const epoch = generation.current;
		setSaving(true);
		try {
			const doc = await paymentDocument(siteId, { payments: rows.map(item => item.row), digest });
			if (epoch !== generation.current) return;
			setDigest(doc.digest);
			setRows(doc.payments.map((row, i) => ({ key: rows[i]?.key ?? ++key.current, row })));
			setDirty(false);
			setError(null);
			feedback.success(t('config.saved'));
		} catch (err) {
			if (epoch !== generation.current) return;
			if (err instanceof ApiError && [401, 403, 404].includes(err.status)) {
				setDirty(false);
				setRows([]);
				setDigest('');
			}
			setError(apiErrorKey(err) ?? 'error.generic');
		} finally {
			if (epoch === generation.current) setSaving(false);
		}
	}

	function update(next: Draft[]) {
		setRows(next);
		setDirty(true);
	}

	async function refresh() {
		if (dirty && !await confirm(discardDraftOptions())) return;
		setDirty(false);
		setRows([]);
		setDigest('');
		setError(null);
		setReload(value => value + 1);
	}

	function move(index: number, delta: number) {
		const next = [...rows];
		next.splice(index + delta, 0, ...next.splice(index, 1));
		update(next);
	}

	const actions = digest && <div className="control-group">
		<Button disabled={saving} onClick={() => update([...rows, {
			key: ++key.current, row: { name: '', icon: 'alipay', url: '', color: '#1677ff', enabled: false }
		}])}>{t('pay.add')}</Button>
		<ActionButton type="primary" loading={saving} disabledReason={!dirty ? t('common.noChanges') : undefined}
			onClick={() => void save()}>{t('common.save')}</ActionButton>
	</div>;

	const body = <>
		{error && <Alert type="error" showIcon title={t(error)}
			description={error === 'error.validation' ? t('pay.validation') : undefined}
			action={!digest || error === 'error.conflict' ? <RetryButton onClick={() => void refresh()} /> : undefined} />}
		{!digest && !error && <PageLoading spec="section" label={t('common.loading')} />}
		{digest && !rows.length && <Empty description={t('pay.empty')} />}
		{rows.map(({ key, row }, index) => {
			const patch = (delta: Partial<Payment>) => update(rows.map(item =>
				item.key === key ? { key, row: { ...row, ...delta } } : item
			));
			const field = (name: keyof Pick<Payment, 'name' | 'url' | 'color' | 'icon' | 'nameZh' | 'nameEn' | 'description' | 'descriptionEn'>) => (
				<label className="field">
					<span className="field-label">{t(`pay.${name}`)}</span>
					<Input size="small" value={row[name] ?? ''} disabled={saving}
						autoComplete="off" spellCheck={false} aria-label={`${t(`pay.${name}`)} ${index + 1}`}
						onChange={e => patch({ [name]: e.target.value })} />
				</label>
			);
			return <Panel key={key} flush={false} title={row.name || t('pay.untitled')}
				actions={<div className="control-group">
					<Switch checked={row.enabled !== false} disabled={saving}
						aria-label={`${t('pay.enabled')} ${index + 1}`}
						checkedChildren={t('pay.enabled')} unCheckedChildren={t('pay.disabled')}
						onChange={enabled => patch({ enabled })} />
					<Button size="small" disabled={saving || !index} onClick={() => move(index, -1)}>{t('common.moveUp')}</Button>
					<Button size="small" disabled={saving || index === rows.length - 1} onClick={() => move(index, 1)}>{t('common.moveDown')}</Button>
					<Button size="small" danger disabled={saving} onClick={async () => {
						if (await confirm({ title: t('pay.remove'), content: row.name, okButtonProps: { danger: true } })) {
							update(rows.filter(item => item.key !== key));
						}
					}}>{t('common.delete')}</Button>
				</div>}>
				<div className="form-grid">
					{field('name')}{field('icon')}{field('color')}
					<label className="field">
						<span className="field-label">{t('pay.mode')}</span>
						<Select size="small" aria-label={`${t('pay.mode')} ${index + 1}`} disabled={saving}
							value={row.mode ?? 'both'} onChange={mode => patch({ mode })}
							options={[{ value: 'both', label: t('pay.both') }, { value: 'qr', label: t('pay.qr') }]} />
					</label>
					{field('nameZh')}{field('nameEn')}{field('description')}{field('descriptionEn')}
				</div>
				{field('url')}
			</Panel>;
		})}
	</>;
	return { body, actions, saving, dirty };
}
