import { useEffect, useRef, useState } from 'react';
import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';
import { getSiteTheme, type BuildTask } from '../../../../lib/api/management';
import { deployTheme, type ThemeDeploymentSelection } from '../../../../lib/api/delivery';
import type { ContentTargetGuard } from '../../../../lib/api/content-workflow';
import { useConfirmDialog } from '../../../../lib/ui/confirmation';
import { useFeedback } from '../../../../lib/ui/feedback';
import { t } from '../../../../lib/i18n/index';
import { apiErrorKey } from '../../../../lib/i18n/errors';

interface Props {
	siteId: string;
	disabled?: boolean;
	saveFirst?: boolean;
	primary?: boolean;
	contentTarget?: ContentTargetGuard | null;
	draft?: { label: string; save: () => Promise<ThemeDeploymentSelection | null> };
	onQueued?: (build: BuildTask) => void;
}

export default function DeployThemeButton({ siteId, contentTarget, draft, disabled, saveFirst, primary, onQueued }: Props) {
	const [busy, setBusy] = useState(false);
	const generation = useRef(0);
	const feedback = useFeedback();
	const confirm = useConfirmDialog(siteId);
	const navigate = useNavigate();
	const label = t(saveFirst ? 'delivery.saveAndDeploy' : 'delivery.deployTheme');
	useEffect(
		() => () => {
			generation.current++;
		},
		[siteId]
	);

	async function submit() {
		if (busy || disabled || contentTarget === null) return;
		const token = generation.current;
		setBusy(true);
		try {
			let candidate = draft;
			if (!candidate) {
				const { selection } = await getSiteTheme(siteId);
				if (generation.current !== token) return;
				if (!selection.theme || !selection.selected) {
					feedback.warning(t('error.noThemeSelected'));
					return;
				}
				const target = {
					themeId: selection.theme.themeId,
					themeVersion: selection.theme.version,
					themeSelectionRevision: selection.revision
				};
				candidate = {
					label: `${target.themeId} @ ${target.themeVersion}`,
					save: async () => target
				};
			}
			if (
				!(await confirm({
					title: label,
					content: (
						<>
							{candidate.label}
							<p>{t('delivery.deployConfirm')}</p>
						</>
					),
					okText: label,
					cancelText: t('common.cancel')
				}))
			)
				return;
			if (generation.current !== token) return;
			const selection = await candidate.save();
			if (!selection || generation.current !== token) return;
			const build = await deployTheme(siteId, selection, contentTarget);
			if (generation.current !== token) return;
			if (onQueued) onQueued(build);
			else navigate(`/sites/${encodeURIComponent(siteId)}/releases?${new URLSearchParams({ tab: 'activity', buildId: build.id })}`);
		} catch (error) {
			if (generation.current === token) feedback.error(t(apiErrorKey(error) ?? 'error.generic'));
		} finally {
			if (generation.current === token) setBusy(false);
		}
	}

	return (
		<Button type={primary ? 'primary' : 'default'} loading={busy} disabled={disabled || contentTarget === null} onClick={() => void submit()}>
			{label}
		</Button>
	);
}
