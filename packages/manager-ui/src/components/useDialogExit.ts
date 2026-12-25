import { useLayoutEffect, useState } from "react";

// Parent-owned selections survive normal dismissal until Ant restores focus.
// Revocation and navigation can still unmount the surface immediately.
export function useDialogExit(onClose: () => void, identity?: unknown) {
  const [open, setOpen] = useState(true);
  useLayoutEffect(() => setOpen(true), [identity]);
  return { open, dismiss: () => setOpen(false), afterClose: () => { if (!open) onClose(); },
    afterOpenChange: (visible: boolean) => { if (!visible && !open) onClose(); } };
}
