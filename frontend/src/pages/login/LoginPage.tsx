import { useLoginWave } from '../../components/auth/useLoginWave';
import AuthLayout from '../../components/auth/AuthLayout';
import { authDestination, requestedWorkspace } from '../../lib/navigation/query';
/**
 * LoginPage: passkey sign-in is the routine entry; the CLI one-time code is
 * the identity-proofing and recovery entry. Before platform initialization
 * the page shows the exact CLI steps AND the code form, so the init code can
 * be redeemed right here. A code redemption for an account without a
 * credential lands on the binding page instead of the console.
 */
import { useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSyncExternalStore } from 'react';
import { Alert, Button, Card, Divider, Form, Input, Typography } from 'antd';
import { apiErrorKey } from '../../lib/i18n/errors';
import { t, type MessageKey } from '../../lib/i18n/index';
import {
	sessionSnapshot,
	signInWithCode,
	signInWithPasskey,
	subscribeSession
} from '../../lib/session/index';
import { WebAuthnError } from '../../lib/webauthn/index';

interface CodeForm {
	code: string;
}

function webauthnErrorKey(err: unknown): MessageKey {
	if (err instanceof WebAuthnError) {
		switch (err.kind) {
			case 'cancelled':
				return 'webauthn.cancelled';
			case 'duplicate':
				return 'webauthn.duplicate';
			case 'rp-mismatch':
				return 'webauthn.rpMismatch';
			case 'insecure-context':
				return 'webauthn.insecureContext';
			case 'unsupported':
				return 'webauthn.unsupported';
			default:
				return 'webauthn.unknown';
		}
	}
	return apiErrorKey(err) ?? 'error.generic';
}

function InitGuide() {
	return (
		<Card title={t('login.initTitle')} className="auth-card">
			<Typography.Paragraph>{t('login.initDescription')}</Typography.Paragraph>
			<Typography.Paragraph>
				<Typography.Text strong>1. </Typography.Text>
				{t('login.initStep1')}
			</Typography.Paragraph>
			<Typography.Paragraph className="code-hint">
				fuyao-admin init-admin --username &lt;name&gt;
			</Typography.Paragraph>
			<Typography.Paragraph>
				<Typography.Text strong>2. </Typography.Text>
				{t('login.initStep2')}
			</Typography.Paragraph>
			<Typography.Paragraph style={{ marginBottom: 0 }}>
				<Typography.Text strong>3. </Typography.Text>
				{t('login.initStep3')}
			</Typography.Paragraph>
		</Card>
	);
}

function CodeRedeemForm({ onDone, busy, blocked = false, onBusyChange }: {
	onDone: (status: string) => void;
	busy: boolean;
	blocked?: boolean;
	onBusyChange: (busy: boolean) => void;
}) {
	const wave = useLoginWave();
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);

	async function handleExchange(values: CodeForm) {
		if (busy || blocked) return;
		const play = wave.prepare();
		onBusyChange(true);
		setErrorKey(null);
		try {
			onDone(await signInWithCode(values.code.trim()));
			play?.();
		} catch (err) {
			setErrorKey(apiErrorKey(err) ?? 'error.generic');
		} finally {
			onBusyChange(false);
		}
	}

	return (
		<Form<CodeForm> layout="vertical" onFinish={handleExchange} disabled={busy || blocked} scrollToFirstError={{ focus: true }}>
			{errorKey ? (
				<Alert type="error" showIcon title={t(errorKey)} style={{ marginBottom: 16 }} />
			) : null}
			<Form.Item
				name="code"
				label={session.platformInitialized ? t('login.recoveryLabel') : t('login.codeLabel')}
				rules={[{ required: true, whitespace: true, message: t('login.codeRequired') }]}
			>
				<Input autoComplete="one-time-code" placeholder="XXXX-XXXX-XXXX-XXXX" allowClear />
			</Form.Item>
			<Button {...wave.button} type={session.platformInitialized ? 'default' : 'primary'} htmlType="submit" block loading={busy}>
				{t('login.action')}
			</Button>
			{session.platformInitialized ? (
				<Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
					{t('login.codeHint')}
				</Typography.Paragraph>
			) : null}
		</Form>
	);
}

export default function LoginPage() {
	const navigate = useNavigate();
	const next = requestedWorkspace(useLocation().search);
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const [busy, setBusy] = useState(false);
	const [redeeming, setRedeeming] = useState(false);
	const wave = useLoginWave();
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const [showRecovery, setShowRecovery] = useState(false);
	const recoveryId = useId();

	function handleDone(status: string) {
		navigate(status === 'restricted' ? authDestination('/register-passkey', next) : next ?? '/sites', { replace: true });
	}

	async function handlePasskey() {
		if (busy || redeeming) return;
		const play = wave.prepare();
		setBusy(true);
		setErrorKey(null);
		try {
			await signInWithPasskey();
			navigate(next ?? '/sites', { replace: true });
			play?.();
		} catch (err) {
			setErrorKey(webauthnErrorKey(err));
		} finally {
			setBusy(false);
		}
	}

	if (!session.platformInitialized) {
		return (
			<AuthLayout>
					<InitGuide />
					<Card title={t('login.title')} className="auth-card">
						<CodeRedeemForm onDone={handleDone} busy={redeeming} onBusyChange={setRedeeming} />
					</Card>
			</AuthLayout>
		);
	}

	return (
		<AuthLayout>
			<Card title={t('login.title')} className="auth-card">
				{errorKey ? (
					<Alert type="error" showIcon title={t(errorKey)} style={{ marginBottom: 16 }} />
				) : null}
				<Button
					{...wave.button}
					type="primary"
					block
					loading={busy}
					disabled={!session.passkeyAvailable || redeeming}
					onClick={() => void handlePasskey()}
				>
					{t('login.passkeyAction')}
				</Button>
				{!session.passkeyAvailable && (
					<Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
						{t('login.passkeyUnavailable')}
					</Typography.Paragraph>
				)}
				<Button
					type="link"
					aria-expanded={showRecovery}
					aria-controls={recoveryId}
					disabled={redeeming}
					style={{ paddingInline: 0, marginTop: 8 }}
					onClick={() => setShowRecovery((open) => !open)}
				>
					{t(showRecovery ? 'login.hideRecovery' : 'login.useRecovery')}
				</Button>
				<div id={recoveryId} hidden={!showRecovery}>
					<Divider style={{ margin: '16px 0' }} />
					<CodeRedeemForm onDone={handleDone} busy={redeeming} blocked={busy} onBusyChange={setRedeeming} />
				</div>
			</Card>
		</AuthLayout>
	);
}
