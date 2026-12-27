import { theme } from "antd";
import { skinRenderer } from "./renderers";

function usePresentation() {
  const { token } = theme.useToken();
  return skinRenderer("managerSkin" in token ? token.managerSkin : undefined).presentation;
}

export function ThemeRail() {
  const Rail = usePresentation()?.Rail;
  return Rail ? <Rail /> : null;
}

export function TechnologyBackdrop() {
  const Backdrop = usePresentation()?.Backdrop;
  return Backdrop ? <Backdrop /> : null;
}
