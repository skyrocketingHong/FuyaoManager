export const navy = {
  background: "#040e21", sidebar: "#071832", card: "#0b213e",
  surface: "#102f50", elevated: "#143659", muted: "#193e63",
  canvas: "#071b33", grid: "#245275", stage: "#030b17",
  foreground: "#eaf4ff", secondary: "#afc8e6",
  border: "#23547a", controlBorder: "#80abd2",
  good: "#51d6a2", warning: "#ffc363", danger: "#ff9ca4", info: "#80baff",
  accent: "#53d6ff", fill: "#126be8", hover: "#2370e8", outline: "#62b9f6", selected: "#124978",
  series: ["#4cc9ff", "#45e0c1", "#a78bfa", "#ffd166", "#7ea8ff", "#f58fc7", "#a4de75", "#ff9f66"],
};

export const techAccents = {
  blue: navy.accent, teal: "#53efd3", ocean: "#448cff", jade: "#35d99b",
  cyan: "#36e4ff", violet: "#c3a1ff", gold: "#ffd175", silver: "#d7e1ec",
} as const;

const grounds = new Map<string, string>([
  [techAccents.teal, "#031b1c"], [techAccents.ocean, "#030d24"], [techAccents.jade, "#031a15"],
  [techAccents.cyan, "#02171e"], [techAccents.violet, "#110b24"], [techAccents.gold, "#1b1207"],
  [techAccents.silver, "#10151d"],
]);

// Recolor the surface ramp, keeping relative depth and a dark neutral floor.
// Status, alarm and measurement colors are deliberately independent.
export function techPalette(accent: string) {
  if (accent === navy.accent) return navy;
  const rgb = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
  const min = Math.min(...rgb), span = Math.max(...rgb) - min;
  const tint = (floor: number, depth: number) => "#" + rgb.map(channel =>
    Math.round(floor + depth * (channel - min) / Math.max(48, span)).toString(16).padStart(2, "0")).join("");
  return {
    ...navy, background: grounds.get(accent) ?? tint(8, 23), sidebar: tint(11, 30), card: tint(16, 39),
    surface: tint(22, 45), elevated: tint(26, 52), muted: tint(31, 56),
    canvas: tint(11, 28), grid: tint(38, 46), stage: tint(5, 16),
    border: tint(47, 56), controlBorder: tint(142, 62),
    foreground: tint(237, 17), secondary: tint(185, 38),
  };
}
