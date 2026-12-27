import { palettes } from "../standard/palette";

export const glassAccents = {
  blue: "#007aff",
  teal: "#008e88",
  ocean: "#365fe1",
  violet: "#8055d5",
  rose: "#d83976",
  gold: "#c67308",
};
export function glassPalette(mode: keyof typeof palettes) {
  return mode === "light"
    ? {
        ...palettes.light,
        background: "#e8f1fc",
        foreground: "#101d32",
        secondary: "#34455b",
        sidebar: "#f3f8ff",
        elevated: "#f9fcff",
        surface: "#eff6ff",
        muted: "#e0ecf9",
        border: "#bdcee3",
        canvas: "#eaf2fe",
        controlBorder: "#657b94",
        info: "#1455b6",
      }
    : {
        ...palettes.dark,
        background: "#0c1220",
        foreground: "#f6faff",
        secondary: "#d3e1f6",
        card: "#161f31",
        sidebar: "#101b2c",
        elevated: "#202c40",
        surface: "#1b273a",
        muted: "#26354b",
        border: "#3d526d",
        canvas: "#121d2e",
        controlBorder: "#98acca",
        info: "#96c9ff",
      };
}
