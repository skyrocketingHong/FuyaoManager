import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { version as productVersion, buildNumber } from '../../../package.json';
import { displayVersion } from '../../lib/updates/version.mjs';
import { StatusPopover } from 'manager-ui/operationbar';
import { VersionText } from 'manager-ui/indicators';
import { api } from '../../lib/api/client';
import { t } from '../../lib/i18n/index';

const version = displayVersion(productVersion);
type RuntimeVersion = { version: string; buildNumber?: string; commit: string };

export default function PlatformVersion({ compact = false, admin = false }: { compact?: boolean; admin?: boolean }) {
	const [open, setOpen] = useState(false);
	const [runtime, setRuntime] = useState<RuntimeVersion>();
	const [failed, setFailed] = useState(false);
	const pending = !runtime && !failed;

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
		<div data-overflow-skip="" className={compact ? 'sidebar-version sidebar-version--compact' : 'sidebar-version'}>
			<StatusPopover
				placement="topLeft"
				open={open}
				onOpenChange={(next) => {
					if (next) setFailed(false);
					setOpen(next);
				}}
				className="version-capsule"
				label={t('common.versionDetails', { version })}
				content={
					<div className="version-popover-content">
						<div className="version-facts" aria-busy={open && pending}>
							<span>
								{t('updates.appLabel')} <VersionText>{version} ({buildNumber})</VersionText>
							</span>
							<div className="version-runtime" role="status">
								{pending && (
									<span className="version-loading">
										<span className="status-trigger-wave" aria-hidden="true"><i /><i /><i /><i /></span>
										{t('common.loading')}
									</span>
								)}
								<div className="version-result" aria-hidden={pending}>
									<span>
										{failed && t('updates.versionUnknown')}
										{runtime && (
											<>
												{t('updates.backendLabel')}{' '}
												<VersionText>{displayVersion(runtime.version)}{runtime.buildNumber && ` (${runtime.buildNumber})`}</VersionText>
											</>
										)}
									</span>
									<VersionText className="version-commit">{runtime?.commit ?? ''}</VersionText>
								</div>
							</div>
						</div>
						{admin && <Link to="/updates" onClick={() => setOpen(false)}>{t('nav.updates')}</Link>}
					</div>
				}
			>
				<span>{t('updates.versionTag')}</span><VersionText>{version}</VersionText>
			</StatusPopover>
		</div>
	);
}
