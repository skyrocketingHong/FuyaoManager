import { glassPalette, glassAccents } from "./skins/liquid-glass/palette";
import { palettes } from "./skins/standard/palette";
import { navy, techAccents, techPalette } from "./skins/navy-tech/palette";
export { palettes, navy, techAccents, techPalette };

export const DEFAULT_PLATFORM_ACCENT = "#1677ff";
export const platformSkins = ["standard", "navy-tech", "liquid-glass"] as const;
export type PlatformSkin = typeof platformSkins[number];
type Mode = keyof typeof palettes;
type SkinDefinition = {
  name: string;
  defaultAccent: string;
  accents?: Readonly<Record<string, string>>;
  fixedMode?: Mode;
  effects: boolean;
  backdrop: boolean;
  glass?: boolean;
  palette: (mode: Mode, accent: string) => typeof palettes[Mode];
  recommended?: Pick<typeof navy, "selected" | "fill" | "hover" | "outline">;
};

const skins: Record<PlatformSkin, SkinDefinition> = {
  standard: {
    name: "商务", defaultAccent: DEFAULT_PLATFORM_ACCENT, effects: false, backdrop: false,
    palette: mode => palettes[mode],
  },
  "liquid-glass": {
    name: "液态玻璃", defaultAccent: glassAccents.blue, accents: glassAccents,
    effects: true, backdrop: true, glass: true, palette: glassPalette,
  },
  "navy-tech": {
    name: "科技", defaultAccent: navy.accent, accents: techAccents, fixedMode: "dark",
    effects: true, backdrop: true, palette: (_, accent) => techPalette(accent), recommended: navy,
  },
};

// A closed registry keeps application and bridge inputs out of the renderer map.
export function defineSkins<Id extends string>(ids: readonly Id[], definitions: Record<Id, SkinDefinition>) {
  return (value: unknown) => {
    const id = ids.find(item => item === value) ?? ids[0];
    return { id, ...definitions[id] };
  };
}
export const skinDefinition = defineSkins(platformSkins, skins);
