export const platformSkins = ["standard", "navy-tech"] as const;
export type PlatformSkin = typeof platformSkins[number];

export const navy = {
  background: "#07162c", sidebar: "#091e39", card: "#0e2848",
  surface: "#133355", elevated: "#173c60", muted: "#1b426b",
  canvas: "#091f38", grid: "#244563", stage: "#050e1c",
  foreground: "#eaf4ff", secondary: "#afc8e6",
  border: "#295378", controlBorder: "#80abd2",
  good: "#51d6a2", warning: "#ffc363", danger: "#ff9ca4", info: "#80baff",
  accent: "#53d6ff", fill: "#126be8", hover: "#2370e8", outline: "#62b9f6", selected: "#124978",
  series: ["#4cc9ff", "#45e0c1", "#a78bfa", "#ffd166", "#7ea8ff", "#f58fc7", "#a4de75", "#ff9f66"],
};

export const palettes = {
  dark: {
    background: "#10151d",
    foreground: "#e7edf5",
    card: "#181f2a",
    elevated: "#202938",
    muted: "#253143",
    secondary: "#a9b8cc",
    border: "#344155",
    controlBorder: "#71849e",
    sidebar: "#141b25",
    canvas: "#141c27",
    grid: "#29374a",
    surface: "#202938",
    stage: "#0b1017",
    good: "#7bd4a7",
    warning: "#e9bd73",
    danger: "#ff9ca4",
    info: "#80b3ff",
  },
  light: {
    background: "#f2f5fa",
    foreground: "#1e293b",
    card: "#ffffff",
    elevated: "#ffffff",
    muted: "#e9eef5",
    secondary: "#526176",
    border: "#d8e1ee",
    controlBorder: "#7b8a9e",
    sidebar: "#f9fbff",
    canvas: "#edf2f8",
    grid: "#d8e2ee",
    surface: "#f6f8fc",
    stage: "#e2e8f0",
    good: "#237b4b",
    warning: "#946200",
    danger: "#c63742",
    /* 信息状态色需在 6% 混合底上保持 ≥4.5:1 对比度，比强调色更深一档 */
    info: "#1668dc",
  },
};
