import { useEffect, useRef, useState } from 'react';
import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';
import { getSiteTheme } from '../../../../lib/api/management';
import { deployTheme, type ThemeDeploymentSelection } from '../../../../lib/api/delivery';
import type { ContentTargetGuard } from '../../../../lib/api/content-workflow';
import { useConfirmDialog } from '../../../../lib/ui/confirmation';
import { useFeedback } from '../../../../lib/ui/feedback';
import { t } from '../../../../lib/i18n/index';
import { apiErrorKey } from '../../../../lib/i18n/errors';

interface Props {
	siteId: string;
	contentTarget?: ContentTargetGuard | null;
	draft?: { label: string; save: () => Promise<ThemeDeploymentSelection | null> };
}

export default function DeployThemeButton({ siteId, contentTarget, draft }: Props) {
	const [busy, setBusy] = useState(false);
	const generation = useRef(0);
	const feedback = useFeedback();
	const confirm = useConfirmDialog(siteId);
	const navigate = useNavigate();
	useEffect(
		() => () => {
			generation.current++;
		},
		[siteId]
	);

	async function submit() {
		if (busy || contentTarget === null) return;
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
					title: t('delivery.deployTheme'),
					content: (
						<>
							{candidate.label}
							<p>{t('delivery.deployConfirm')}</p>
						</>
					),
					okText: t('delivery.deployTheme'),
					cancelText: t('common.cancel')
				}))
			)
				return;
			if (generation.current !== token) return;
			const selection = await candidate.save();
			if (!selection || generation.current !== token) return;
			const build = await deployTheme(siteId, selection, contentTarget);
			if (generation.current === token) navigate(`/sites/${siteId}/releases?task=${build.id}`);
		} catch (error) {
			if (generation.current === token) feedback.error(t(apiErrorKey(error) ?? 'error.generic'));
		} finally {
			if (generation.current === token) setBusy(false);
		}
	}

	return (
		<Button loading={busy} disabled={contentTarget === null} onClick={() => void submit()}>
			{t('delivery.deployTheme')}
		</Button>
	);
}
