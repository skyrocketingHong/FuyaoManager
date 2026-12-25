import { App, type ModalFuncProps } from "antd";
import { useCallback, useLayoutEffect, useRef, type MouseEvent } from "react";

type DialogAction = Pick<ModalFuncProps, "title" | "content" | "okText" | "cancelText" | "okButtonProps" | "mask"> & {
  onConfirm?: () => void;
};

export function useDialogConfirmation(scope?: string | number | boolean) {
  const { modal } = App.useApp();
  const pending = useRef<{ destroy: () => void; settle: (confirmed: boolean) => void } | undefined>(undefined);

  useLayoutEffect(() => () => {
    const dialog = pending.current;
    pending.current = undefined;
    dialog?.settle(false);
    dialog?.destroy();
  }, [modal, scope]);

  return useCallback(({ onConfirm, ...props }: DialogAction) => {
    if (pending.current) return Promise.resolve(false);
    return new Promise<boolean>((settle) => {
      let confirmed = false;
      const dialog = modal.confirm({
        ...props,
        focusable: { autoFocusButton: "cancel" },
        onOk: () => { confirmed = true; },
        afterClose: () => {
          if (pending.current !== entry) return;
          pending.current = undefined;
          settle(confirmed);
          // The confirmation returns focus to its parent before that parent closes or changes.
          if (confirmed) onConfirm?.();
        },
      });
      const entry = { destroy: dialog.destroy, settle };
      pending.current = entry;
    });
  }, [modal]);
}

export { useDialogExit } from "./useDialogExit";

export function captureDialogTrigger(event: MouseEvent<HTMLElement>) {
  const trigger = event.currentTarget;
  const rect = trigger.getBoundingClientRect();
  // Pointer activation does not focus buttons in every browser. The dialog
  // remembers the active element so its native return-to-trigger path can run.
  trigger.focus({ preventScroll: true });
  return {
    mousePosition: { x: rect.left + rect.width / 2 + window.scrollX, y: rect.bottom + window.scrollY },
    className: event.detail === 0 ? "anchored-dialog-keyboard" : undefined,
    transitionName: "anchored-dialog",
  };
}
