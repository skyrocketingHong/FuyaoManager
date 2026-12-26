export const platformSkins = ["standard", "navy-tech"] as const;
export type PlatformSkin = typeof platformSkins[number];

export { palettes } from "./skins/standard/palette";
export { navy, techPalette, techAccents } from "./skins/navy-tech/palette";
