import type { ButtonProps } from 'antd';
import type { ReactNode } from 'react';
import { VersionBadge as LibraryVersionBadge } from 'fuyao-web-ui/indicators';
import { t } from '../lib/i18n/index';

export default function VersionBadge({
	version,
	label,
	details,
	onOpenChange,
	size = 'small'
}: {
	version: string;
	label?: string;
	details: ReactNode;
	onOpenChange?: (open: boolean) => void;
	size?: ButtonProps['size'];
}) {
	return (
		<LibraryVersionBadge
			version={version}
			label={label}
			details={details}
			onOpenChange={onOpenChange}
			size={size}
			tableTitle={t('common.buildDetails')}
			popoverLabel={t('common.versionDetails', { version })}
		/>
	);
}
