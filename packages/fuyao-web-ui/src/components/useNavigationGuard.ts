import { useEffect } from "react";

export const beforeWorkspaceSelection = "platform:before-workspace-selection";

export function useNavigationGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const block = (event: Event) => event.preventDefault();
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // eslint-disable-next-line typescript/no-deprecated -- 兼容只认 returnValue 的旧浏览器，离开确认需同时设置
      event.returnValue = "";
    };
    window.addEventListener("platform:before-navigate", block);
    window.addEventListener(beforeWorkspaceSelection, block);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("platform:before-navigate", block);
      window.removeEventListener(beforeWorkspaceSelection, block);
      window.removeEventListener("beforeunload", unload);
    };
  }, [dirty]);
}
