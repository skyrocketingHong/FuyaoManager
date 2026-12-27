import type { Kind, Motion } from "../motion/motionTokens";
import { skinDefinition } from "./skins";

export function applySkinMotion(kind: Kind, style: CSSStyleDeclaration, t: Motion) {
  const pace = Number(style.getPropertyValue("--lg-pace"));
  if (pace >= 0.5 && pace <= 2 && skinDefinition(style.getPropertyValue("--ui-skin").trim()).glass) {
    const value = (key: string) => parseFloat(style.getPropertyValue("--lg-" + key));
    t.speed = pace;
    if (kind === "page" || kind === "list") {
      t.duration = value("page") || t.duration;
      t.offset = value("travel") || 0;
      t.stagger = value("stagger") || 0;
    } else if (kind === "menu" || kind === "submenu" || kind === "panel") {
      t.duration = value("popup") || t.duration;
      const spring = value("spring") || 1;
      t.bounce = kind === "panel" ? 1 / spring : spring;
    }
  }
}
