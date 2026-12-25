import type { ButtonProps } from 'antd';
import { ActionButton as LibraryActionButton } from 'fuyao-web-ui/buttons';
import Icon, { replayIcon } from './icons/Icon';
import { t } from '../lib/i18n/index';

export default function ActionButton({
	disabledReason,
	disabled,
	loading,
	className,
	onClick,
	...props
}: ButtonProps & { disabledReason?: string }) {
	return (
		<LibraryActionButton
			{...props}
			className={className}
			disabled={disabled}
			loading={loading}
			disabledReason={disabledReason}
			blockMode="aria"
			onTrigger={replayIcon}
			onClick={onClick}
		/>
	);
}

type StandardActionProps = Omit<ButtonProps, 'children' | 'icon'> & { disabledReason?: string };

export function RefreshButton(props: StandardActionProps) {
	return (
		<ActionButton
			{...props}
			aria-label={props['aria-label'] ?? t('common.refresh')}
			icon={<Icon name="refreshCw" size={16} />}
		>
			{t('common.refresh')}
		</ActionButton>
	);
}

export function RetryButton(props: StandardActionProps) {
	return (
		<ActionButton
			{...props}
			aria-label={props['aria-label'] ?? t('common.retry')}
			icon={<Icon name="refreshCw" size={16} />}
		>
			{t('common.retry')}
		</ActionButton>
	);
}
