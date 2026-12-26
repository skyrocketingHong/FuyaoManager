import { useState } from 'react';
import { Alert, Button, Input, Select, Switch } from 'antd';
import { VersionText } from 'manager-ui/indicators';
import { Panel } from 'manager-ui/cards';
import { t } from '../../lib/i18n';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';
import { useConfirmDialog } from '../../lib/ui/confirmation';
import { currentAuthGeneration } from '../../lib/api/client';
import type { UpdatePageProps } from './UpdatesPage';

export default function UpdateSettings({ data, manager, disabled: blocked, onError }: UpdatePageProps) {
	const confirmDialog = useConfirmDialog(currentAuthGeneration());
	const [verifying, setVerifying] = useState(false);
	const disabled = blocked || verifying;
	const [draft, setDraft] = useState({ token: '', repository: '', channel: '' });
	const { token } = draft;
	const setToken = (token: string) => setDraft({ token, repository: data.repository, channel: data.channel });
	const changed = !!token && (draft.repository !== data.repository || draft.channel !== data.channel);
	useUnsavedGuard(!!token);
	return (
		<>
			<Panel flush={false} title={t('updates.policy')}>
				<div className="maintenance-controls">
					<label>
						<span>{t('updates.channel')}</span>
						<Select<'main' | 'dev'>
							aria-label={t('updates.channel')}
							value={data.channel as 'main' | 'dev'}
							disabled={disabled || !!token}
							title={token ? t('updates.pendingToken') : undefined}
							options={[
								{ value: 'main', label: t('updates.main') },
								{ value: 'dev', label: t('updates.dev') }
							]}
							onChange={(channel) => void manager.run({ action: 'channel', channel })}
						/>
					</label>
					<label>
						<span>{t('updates.auto')}</span>
						<Switch
							checked={data.auto}
							disabled={disabled}
							onChange={(on) => {
								if (!on) void manager.run({ action: 'auto', on });
								else
									void confirmDialog({
										title: t('updates.auto'),
										content: t('updates.autoNotice'),
										okText: t('updates.enableAuto'),
										cancelText: t('common.cancel'),
										onOk: () => manager.run({ action: 'auto', on }).then(() => undefined)
									});
							}}
						/>
					</label>
					<label>
						<span>{t('updates.pin')}</span>
						<Switch
							checked={data.pinned}
							disabled={disabled}
							onChange={(on) => void manager.run({ action: 'pin', on })}
						/>
					</label>
				</div>
			</Panel>
			<Panel flush={false} title={t('updates.credentials')}>
				<p>{t('updates.source')} <VersionText>{data.repository}</VersionText></p>
				{changed && <Alert type="warning" showIcon title={t('updates.credentialsChanged')} />}
				<form
					className="updates-token"
					onSubmit={async (event) => {
						event.preventDefault();
						if (disabled || !token.trim() || changed) return;
						setVerifying(true);
						const current = await manager.refresh();
						setVerifying(false);
						if (!current?.enabled || current.repository !== draft.repository ||
							current.channel !== draft.channel || current.updating || current.checking ||
							current.task?.status === 'recovery_required') {
							if (!current || current.repository === draft.repository && current.channel === draft.channel)
								onError(t('updates.changed'));
							return;
						}
						onError('');
						if (await manager.run({ action: 'token', token })) setToken('');
					}}
				>
					<label htmlFor="github-update-token">{t('updates.token')}</label>
					<p id="github-update-token-hint" className="subtle">
						{t(token ? 'updates.pendingToken' : data.tokenSet ? 'updates.tokenSet' : 'updates.publicAccess')}
					</p>
					<Input.Password
						id="github-update-token"
						aria-describedby="github-update-token-hint"
						autoComplete="off"
						value={token}
						maxLength={512}
						readOnly={changed}
						onChange={(event) => setToken(event.target.value)}
						disabled={disabled}
					/>
					{token && <Button disabled={disabled} onClick={() => setToken('')}>{t('common.cancel')}</Button>}
					<Button type="primary" htmlType="submit" disabled={disabled || !token.trim() || changed}>
						{t('common.save')}
					</Button>
					<Button
						disabled={disabled || !!token || !data.tokenSet}
						danger
						onClick={() => void confirmDialog({
							title: t('updates.clearToken'),
							content: t('updates.clearTokenNotice', { repo: data.repository }),
							okText: t('updates.clearToken'),
							cancelText: t('common.cancel'),
							okButtonProps: { danger: true },
							onOk: async () => {
								onError('');
								const current = await manager.refresh();
								if (
									!current?.enabled ||
									current.repository !== data.repository ||
									!current.tokenSet ||
									current.updating ||
									current.checking ||
									current.task?.status === 'recovery_required'
								) {
									onError(t('updates.credentialsChanged'));
									return;
								}
								await manager.run({ action: 'token', token: '' });
							}
						})}
					>
						{t('updates.clearToken')}
					</Button>
				</form>
			</Panel>
		</>
	);
}
