/**
 * The AI action: a small outlined button with the Kubai "sparkles" glyph.
 * It runs one model call for the piece of content beside it, shows its
 * busy state on the button and reports a failure next to it; run()
 * applies the result to the caller's draft. Nothing is saved by the
 * button itself.
 */
import { useState, type ReactNode } from 'react';
import { Alert, Button } from 'antd';
import Icon from './icons/Icon';
import { ApiError } from '../lib/api/client';
import { apiErrorKey } from '../lib/i18n/errors';
import { t } from '../lib/i18n/index';

export default function AiAction({
	label,
	title,
	run,
	disabled,
	children
}: {
	/** The accessible name of the button. */
	label: string;
	/** A short heading for the failure shown under the button. */
	title?: ReactNode;
	run: () => Promise<unknown>;
	disabled?: boolean;
	children?: ReactNode;
}) {
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	async function click() {
		if (busy) return;
		setBusy(true);
		setFailure(null);
		try {
			// The caller applies the result inside run().
			await run();
		} catch (error) {
			const key = apiErrorKey(error);
			const detail = error instanceof ApiError ? error.detail : null;
			setFailure(key ? t(key) : detail || t('ai.failed'));
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="ai-action">
			<Button
				size="small"
				loading={busy}
				disabled={disabled || busy}
				onClick={() => void click()}
				aria-label={label}
				icon={!busy ? <Icon name="sparkles" size={16} /> : undefined}
			>
				{children ?? label}
			</Button>
			{failure && <Alert type="warning" showIcon title={title} description={failure} />}
		</div>
	);
}
