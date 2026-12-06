import type { ButtonProps } from 'antd';
import { useState, type ReactNode } from 'react';
import { t } from '../lib/i18n/index';
import VersionText from './VersionText';
import VersionPopover from './layout/VersionPopover';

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
	const [open, setOpen] = useState(false);
	return (
		<VersionPopover
			open={open}
			size={size}
			tableTitle={t('common.buildDetails')}
			label={t('common.versionDetails', { version })}
			content={details}
			onOpenChange={(next) => {
				setOpen(next);
				onOpenChange?.(next);
			}}
		>
			{label && <span className="version-badge-label">{label}</span>}
			<VersionText>{version}</VersionText>
		</VersionPopover>
	);
}
