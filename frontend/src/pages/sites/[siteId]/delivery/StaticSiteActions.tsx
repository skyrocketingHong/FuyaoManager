import { Button, Dropdown, Space } from 'antd';
import { useEffect, useRef, useState } from 'react';
import Icon from '../../../../components/icons/Icon';
import { restoreOriginalWebsite, uploadStaticPackage } from '../../../../lib/api/delivery';
import { apiErrorKey } from '../../../../lib/i18n/errors';
import { t } from '../../../../lib/i18n/index';
import { useConfirmDialog } from '../../../../lib/ui/confirmation';
import { useFeedback } from '../../../../lib/ui/feedback';

interface Props {
	siteId: string;
	allowUpload: boolean;
	originalReleaseId?: string;
	onChanged: (buildId?: string) => void;
}

export default function StaticSiteActions({
	siteId,
	allowUpload,
	originalReleaseId,
	onChanged
}: Props) {
	const [busy, setBusy] = useState(false);
	const input = useRef<HTMLInputElement>(null);
	const spa = useRef(false);
	const epoch = useRef(0);
	const confirm = useConfirmDialog(siteId);
	const feedback = useFeedback();
	useEffect(
		() => () => {
			epoch.current++;
		},
		[siteId]
	);

	function choose(spaFallback: boolean) {
		spa.current = spaFallback;
		input.current?.click();
	}

	async function upload(file: File) {
		if (busy) return;
		const current = epoch.current;
		setBusy(true);
		try {
			const build = await uploadStaticPackage(siteId, file, spa.current);
			if (epoch.current === current) {
				feedback.success(t('delivery.packageReady'));
				onChanged(build.id);
			}
		} catch (error) {
			if (epoch.current === current) feedback.error(t(apiErrorKey(error) ?? 'error.generic'));
		} finally {
			if (epoch.current === current) setBusy(false);
		}
	}

	async function restore() {
		if (!originalReleaseId || busy) return;
		const current = epoch.current;
		const approved = await confirm({
			title: t('delivery.restoreOriginal'),
			content: t('delivery.restoreOriginalConfirm'),
			okText: t('delivery.restoreOriginal'),
			cancelText: t('common.cancel'),
			okButtonProps: { danger: true }
		});
		if (!approved || current !== epoch.current) return;
		setBusy(true);
		try {
			await restoreOriginalWebsite(siteId, originalReleaseId);
			if (current === epoch.current) onChanged();
		} catch (error) {
			if (current === epoch.current) feedback.error(t(apiErrorKey(error) ?? 'error.generic'));
		} finally {
			if (current === epoch.current) setBusy(false);
		}
	}

	return (
		<>
			{originalReleaseId && (
				<Button disabled={busy} onClick={() => void restore()}>
					{t('delivery.restoreOriginal')}
				</Button>
			)}
			{allowUpload && (
				<>
					<input
						ref={input}
						type="file"
						accept=".zip,application/zip"
						hidden
						onChange={(event) => {
							const file = event.target.files?.[0];
							event.target.value = '';
							if (file) void upload(file);
						}}
					/>
					<Space.Compact>
						<Button loading={busy} onClick={() => choose(false)}>
							{t('delivery.upload')}
						</Button>
						<Dropdown
							trigger={['click']}
							menu={{
								items: [{ key: 'spa', label: t('delivery.uploadSpa') }],
								onClick: () => choose(true)
							}}
						>
							<Button
								disabled={busy}
								aria-label={t('delivery.uploadOptions')}
								icon={<Icon name="chevronsUpDown" size={16} />}
							/>
						</Dropdown>
					</Space.Compact>
				</>
			)}
		</>
	);
}
