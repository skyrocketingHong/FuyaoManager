/**
 * AccountSettingsPage: self-service account rename. Shows the current
 * username, edits it with draft protection, and applies the change through
 * PATCH /api/v1/account/profile — a failure keeps the draft in the form; a
 * success refreshes the session store so the top bar follows. Every async
 * result is guarded by the account's stable id and the account generation:
 * a rename response for account A can never touch the page or the session
 * after a switch to account B.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useSyncExternalStore } from 'react';
import { Alert, Button, Form, Input, Typography } from 'antd';
import { useFeedback } from '../../lib/ui/feedback';
import Trans from '../../components/i18n/Trans';
import { usePageHeader } from '../../components/PageHeader';
import PageLoading from '../../components/PageLoading';
import { Panel } from '../../components/Panel';
import { updateAccountProfile } from '../../lib/api/management';
import { apiErrorKey } from '../../lib/i18n/errors';
import { t, type MessageKey } from '../../lib/i18n/index';
import { renameCurrentUser, sessionSnapshot, subscribeSession } from '../../lib/session/index';
import { useUnsavedGuard } from '../../lib/editing/useUnsavedGuard';

export default function AccountSettingsPage() {
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const feedback = useFeedback();
	const [saving, setSaving] = useState(false);
	const [username, setUsername] = useState<string | null>(null);
	const [error, setError] = useState<MessageKey | null>(null);
	const formId = useId();
	const usernameId = `${formId}-username`;
	const hintId = `${usernameId}-hint`;
	const errorId = `${usernameId}-error`;
	const invalidUsername = error === 'error.usernameTaken' || error === 'error.validation';
	// The latest logged-in account id, readable from async handlers.
	const userIdRef = useRef<string | null>(null);
	// Account generation: bumped whenever the logged-in account changes and
	// on unmount — a rename response applies only while it still matches.
	const generation = useRef(0);

	const user = session.status === 'authenticated' ? session.user : null;
	const draft = username ?? user?.username ?? '';
	const dirty = user !== null && draft !== user.username;
	useUnsavedGuard(dirty || saving);
	useEffect(() => () => { generation.current++; }, []);

	useEffect(() => {
		// Switching to another account (or losing the session) invalidates
		// everything in flight and resets the draft to the new account's
		// stored username.
		const id = user?.id ?? null;
		if (id !== userIdRef.current) {
			userIdRef.current = id;
			generation.current++;
			setUsername(user?.username ?? null);
			setSaving(false);
			setError(null);
		}
	}, [user]);

	async function handleSave() {
		if (saving || user === null || !dirty) return;
		const targetId = user.id;
		const myGen = generation.current;
		const current = () => generation.current === myGen && sessionSnapshot().user?.id === targetId;
		setSaving(true);
		setError(null);
		try {
			const updated = await updateAccountProfile(draft);
			if (!current()) return;
			// The store double-checks the stable id on its side.
			renameCurrentUser(targetId, updated.username);
			setUsername(updated.username);
			feedback.success(t('account.saved'));
		} catch (err) {
			if (!current()) return;
			// The failure keeps the draft in the form for another attempt.
			setError(apiErrorKey(err) ?? 'error.generic');
		} finally {
			if (current()) setSaving(false);
		}
	}

	const headerActions = (
		<Button type="primary" htmlType="submit" form={formId} loading={saving} disabled={!dirty}>
			<Trans text={t('common.save')} />
		</Button>
	);
	const headerActive = usePageHeader({ actions: headerActions });

	if (user === null) {
		return (
			<div className="page-stack">
				<PageLoading spec="page" label={t('common.loading')} />
			</div>
		);
	}

	return (
		<div className="page-stack">
			{!headerActive ? (
				<div style={{ display: 'flex', justifyContent: 'flex-end' }}>{headerActions}</div>
			) : null}
			<Panel title={t('account.title')}>
				<Form id={formId} layout="vertical" onFinish={() => void handleSave()} disabled={saving}>
					{error && <Alert id={errorId} type="error" showIcon title={t(error)} />}
					<Form.Item label={t('account.usernameLabel')} htmlFor={usernameId}>
						<Input
							id={usernameId}
							value={draft}
							required
							minLength={3}
							maxLength={64}
							pattern={String.raw`[a-z0-9][a-z0-9._\-]{2,63}`}
							status={invalidUsername ? 'error' : undefined}
							onInvalid={() => setError('error.validation')}
							onChange={(event) => {
								setUsername(event.target.value);
								setError(null);
							}}
							aria-describedby={invalidUsername ? `${hintId} ${errorId}` : hintId}
							aria-invalid={invalidUsername}
						/>
					</Form.Item>
					{/* One persistent hint instead of a tooltip plus a repeated line:
						visible to keyboard and screen-reader users alike. */}
					<Typography.Text id={hintId} type="secondary" className="text-caption">
						{t('account.usernameHint')}
					</Typography.Text>
				</Form>
			</Panel>
		</div>
	);
}
