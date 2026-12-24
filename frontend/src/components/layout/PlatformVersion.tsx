import { useEffect, useState } from 'react';
import { version as productVersion, buildNumber } from '../../../package.json';
import { displayVersion } from '../../lib/updates/version.mjs';
import VersionPopover from './VersionPopover';
import VersionText from '../VersionText';
import { api } from '../../lib/api/client';
import { t } from '../../lib/i18n/index';

const version = displayVersion(productVersion);
type RuntimeVersion = { version: string; buildNumber?: string; commit: string };

export default function PlatformVersion({ pageName }: { pageName?: string }) {
	const [open, setOpen] = useState(false);
	const [runtime, setRuntime] = useState<RuntimeVersion>();
	const [failed, setFailed] = useState(false);
	const loading = open && !runtime && !failed;

	useEffect(() => {
		if (!open || runtime) return;
		const controller = new AbortController();
		void api<RuntimeVersion>('GET', '/api/v1/version', { signal: controller.signal })
			.then(({ data }) => {
				if (!controller.signal.aborted) setRuntime(data);
			})
			.catch(() => {
				if (!controller.signal.aborted) setFailed(true);
			});
		return () => controller.abort();
	}, [open, runtime]);

	return (
		<VersionPopover
			open={open}
			loading={loading}
			onOpenChange={(next) => {
				if (next) setFailed(false);
				setOpen(next);
			}}
			label={t('common.versionDetails', { version })}
			content={
				<div className="version-facts" aria-busy={loading}>
					{pageName && <span>{pageName}</span>}
					<span>
						{t('updates.appLabel')} <VersionText>{version} ({buildNumber})</VersionText>
					</span>
					{runtime ? (
						<>
							<span>
								{t('updates.backendLabel')} <VersionText>{displayVersion(runtime.version)}{runtime.buildNumber && ` (${runtime.buildNumber})`}</VersionText>
							</span>
							<VersionText>{runtime.commit}</VersionText>
						</>
					) : (
						<span>{t(failed ? 'updates.versionUnknown' : 'common.loading')}</span>
					)}
				</div>
			}
		>
			<span className="version-badge-label topbar-version-caption">
				<span>{t('updates.versionTag')}</span>
				{loading && (
					<span className="topbar-version-wave" aria-hidden="true">
						<i />
						<i />
						<i />
						<i />
					</span>
				)}
			</span>
			<VersionText>{version}</VersionText>
		</VersionPopover>
	);
}
