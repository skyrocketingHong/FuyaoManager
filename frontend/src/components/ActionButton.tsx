import { Button, Tooltip, type ButtonProps } from 'antd';
import { useId } from 'react';
import Icon, { replayIcon } from './icons/Icon';
import { t } from '../lib/i18n/index';

// robot-platform/libraries/ui/ActionButton.tsx.
export default function ActionButton({
	disabledReason,
	disabled,
	loading,
	className,
	onClick,
	...props
}: ButtonProps & { disabledReason?: string }) {
	const reasonId = useId();
	const describedBy = [props['aria-describedby'], disabledReason ? reasonId : undefined].filter(Boolean).join(' ');
	return (
		<>
			<Tooltip title={disabledReason ?? null} trigger={['hover', 'focus', 'click']}>
				<Button
					{...props}
					className={[className, disabledReason ? 'action-button-blocked' : undefined].filter(Boolean).join(' ')}
					disabled={!disabledReason && disabled}
					loading={loading}
					aria-disabled={disabledReason ? true : props['aria-disabled']}
					aria-describedby={describedBy || undefined}
					onClick={(event) => {
						if (disabledReason) {
							event.preventDefault();
							event.stopPropagation();
							return;
						}
						replayIcon(event.currentTarget);
						onClick?.(event);
					}}
				/>
			</Tooltip>
			{disabledReason && <span hidden id={reasonId}>{disabledReason}</span>}
		</>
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
