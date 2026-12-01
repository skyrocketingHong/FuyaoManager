import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { Alert, Button, Segmented } from 'antd';
import { RetryButton } from '../../components/ActionButton';
import { ViewSwitchLabel } from '../../components/PageHeader';
import { Panel } from '../../components/Panel';
import { useAdminMutation, useAdminQuery } from '../../lib/admin/requests';
import { ApiError, currentAuthGeneration } from '../../lib/api/client';
import { getPublicPageAppearance, putPublicPageAppearance, type PublicPageAppearance } from '../../lib/api/public-page';
import { EditableDoc } from '../../lib/editing/EditableDoc';
import { t } from '../../lib/i18n/index';
import { sessionSnapshot, subscribeSession } from '../../lib/session';
import { useFeedback } from '../../lib/ui/feedback';

function AppearanceChoice<Value extends string>({ label, value, options, disabled, onChange }: {
	label: string;
	value: Value;
	options: { value: Value; label: string }[];
	disabled: boolean;
	onChange: (value: Value) => void;
}) {
	const id = useId();
	return (
		<div className="appearance-setting">
			<span id={id} className="appearance-setting-label">{label}</span>
			<Segmented<Value>
				name={id}
				aria-labelledby={id}
				value={value}
				disabled={disabled}
				classNames={{ root: 'appearance-segmented', label: 'appearance-segmented-label', item: 'view-switch-item' }}
				options={options.map((option) => ({
					value: option.value,
					label: <ViewSwitchLabel active={value === option.value}>{option.label}</ViewSwitchLabel>
				}))}
				onChange={onChange}
			/>
		</div>
	);
}

export default function PublicPageSettings() {
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	if (session.status !== 'authenticated' || session.user?.platformRole !== 'admin') return null;
	return <PublicPageEditor key={`${session.user.id}:${currentAuthGeneration()}`} />;
}

function PublicPageEditor() {
	const [editor] = useState(() => new EditableDoc<PublicPageAppearance>());
	const { baseline, draft, etag, conflict, saving } = useSyncExternalStore(editor.subscribe, editor.getSnapshot);
	const query = useAdminQuery(getPublicPageAppearance);
	const mutation = useAdminMutation();
	const feedback = useFeedback();
	const formId = useId();
	const title = t('settings.publicPage.title');
	const values = query.error ? null : draft ?? baseline;
	const dirty = editor.isDirty();

	useEffect(() => {
		if (query.data) editor.load(query.data.data, query.data.etag);
	}, [query.data, editor]);

	async function save() {
		if (!draft || !dirty || conflict || query.error || mutation.busy) return;
		await mutation.run(
			async () => {
				const submitted = editor.beginSave();
				try {
					return await putPublicPageAppearance(submitted ?? draft, etag);
				} catch (error) {
					editor.rejectSave(error instanceof ApiError && error.status === 412);
					throw error;
				}
			},
			({ data, etag: savedETag }) => {
				editor.resolveSave(data, savedETag);
				feedback.success(t('settings.publicPage.saved'));
			}
		);
	}

	async function syncConflict() {
		if (!baseline || !draft) return;
		await mutation.run(getPublicPageAppearance, ({ data, etag: refreshedETag }) => {
			// Apply only the locally edited fields after fetching the latest version.
			const merged = {
				...data,
				colorScheme: draft.colorScheme === baseline.colorScheme ? data.colorScheme : draft.colorScheme,
				background: draft.background === baseline.background ? data.background : draft.background
			};
			editor.syncAfterConflict(data, refreshedETag);
			editor.setDraft(merged);
		});
	}

	const disabled = mutation.busy || conflict;
	return (
		<Panel
			title={title}
			loading={!values && !query.error}
			actions={values && (
				<Button
					type="primary"
					htmlType="submit"
					form={formId}
					aria-label={t('common.save')}
					aria-busy={saving}
					disabled={!dirty || disabled}
					loading={saving}
				>
					{t('common.save')}
				</Button>
			)}
		>
			{query.error && (
				<Alert
					type={query.error === 'settings.publicPage.unavailable' ? 'warning' : 'error'}
					title={t(query.error)}
					showIcon
					action={<RetryButton onClick={query.reload} />}
				/>
			)}
			{mutation.error && mutation.error !== 'error.conflict' && (
				<Alert type="error" title={t(mutation.error)} showIcon />
			)}
			{conflict && (
				<Alert
					type="warning"
					title={t('error.conflict')}
					showIcon
					action={(
						<Button disabled={mutation.busy} onClick={() => void syncConflict()}>
							{t('posts.conflictAction')}
						</Button>
					)}
				/>
			)}
			{values && (
				<form id={formId} aria-label={title} className="appearance-settings" onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}>
					<AppearanceChoice<PublicPageAppearance['colorScheme']>
						label={t('appearance.mode')}
						value={values.colorScheme}
						disabled={disabled}
						options={[
							{ value: 'system', label: t('appearance.system') },
							{ value: 'light', label: t('appearance.light') },
							{ value: 'dark', label: t('appearance.dark') }
						]}
						onChange={(colorScheme) => editor.mutate((current) => ({ ...current, colorScheme }))}
					/>
					<AppearanceChoice<PublicPageAppearance['background']>
						label={t('settings.publicPage.background')}
						value={values.background}
						disabled={disabled}
						options={[
							{ value: 'aurora', label: t('settings.publicPage.aurora') },
							{ value: 'plain', label: t('settings.publicPage.plain') }
						]}
						onChange={(background) => editor.mutate((current) => ({ ...current, background }))}
					/>
				</form>
			)}
		</Panel>
	);
}
