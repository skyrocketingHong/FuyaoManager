import { App, type ModalFuncProps } from 'antd';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { t } from '../i18n/index';

type ConfirmOptions = Omit<ModalFuncProps, 'onCancel' | 'onOk' | 'focusable'> & {
	onOk?: () => unknown;
};

export function discardDraftOptions(): ConfirmOptions {
	return {
		title: t('draft.leaveTitle'),
		content: t('draft.leaveBody'),
		okText: t('draft.leaveConfirm'),
		cancelText: t('draft.leaveCancel'),
		okButtonProps: { danger: true }
	};
}

// Keep the modal with its owner, and resolve after the trigger regains focus.
export function useConfirmDialog(scope?: string | number) {
	const { modal } = App.useApp();
	const active = useRef<{ destroy: () => void; settle: (accepted: boolean) => void } | null>(null);
	useLayoutEffect(() => () => {
		const dialog = active.current;
		active.current = null;
		dialog?.settle(false);
		dialog?.destroy();
	}, [modal, scope]);

	return useCallback(({ onOk, afterClose, ...options }: ConfirmOptions) => {
		if (active.current) return Promise.resolve(false);
		return new Promise<boolean>((settle) => {
			let accepted = false;
			const dialog = modal.confirm({
				...options,
				focusable: { autoFocusButton: 'cancel', focusTriggerAfterClose: true },
				onOk: async () => {
					if (active.current !== entry) return;
					await onOk?.();
					accepted = true;
				},
				afterClose: () => {
					if (active.current !== entry) return;
					active.current = null;
					settle(accepted);
					afterClose?.();
				}
			});
			const entry = { destroy: dialog.destroy, settle };
			active.current = entry;
		});
	}, [modal]);
}
