// Stable field names for saved preferences. Only integer units cross document
// boundaries. A tuple has one fixed order; do not reorder an existing group.
const fields = {
  light: {
    tint: [0, 0xffffff, 0xf5f7fa],
    opacity: [0, 150, 100],
    thin: [0, 80, 6],
    dense: [0, 95, 22],
    blur: [0, 40, 2],
    saturation: [0, 300, 180],
    brightness: [40, 160, 106],
    contrast: [40, 160, 100],
    rimLight: [0, 200, 100],
    bevel: [0, 250, 100],
    shadow: [0, 300, 100],
  },
  dark: {
    tint: [0, 0xffffff, 0x1e1e22],
    opacity: [0, 150, 100],
    thin: [0, 80, 16],
    dense: [0, 95, 38],
    blur: [0, 40, 2],
    saturation: [0, 300, 160],
    brightness: [40, 160, 80],
    contrast: [40, 160, 100],
    rimLight: [0, 200, 100],
    bevel: [0, 250, 100],
    shadow: [0, 300, 100],
  },
  optics: {
    lens: [0, 1, 1],
    rim: [4, 96, 40],
    edge: [0, 250, 110],
    power: [100, 600, 260],
    dispersion: [0, 40, 0],
    dynamic: [0, 1, 1],
    all: [0, 1, 0],
    autoRadius: [0, 1, 1],
    radius: [0, 60, 22],
    smoothing: [50, 300, 150],
  },
  lightSource: {
    angle: [0, 360, 135],
    width: [1, 4, 1],
    reflection: [0, 100, 48],
    depth: [0, 32, 12],
    track: [0, 1, 1],
    spread: [30, 300, 130],
    lag: [0, 400, 120],
    transmission: [0, 100, 18],
  },
  scene: {
    wallpaper: [0, 6, 1],
    login: [0, 7, 7],
    paused: [0, 1, 0],
    speed: [0, 300, 45],
    intensity: [0, 100, 65],
    exposure: [40, 160, 100],
    softness: [0, 32, 0],
    parallax: [0, 20, 6],
    colorMode: [0, 2, 0],
    color: [0, 0xffffff, 0x007aff],
  },
  motion: {
    pace: [50, 200, 100],
    bounce: [0, 100, 40],
    press: [0, 10, 3],
    stretch: [0, 20, 6],
    navigation: [120, 600, 300],
    popup: [120, 600, 300],
    capsule: [120, 600, 400],
    page: [120, 600, 300],
    travel: [0, 30, 8],
    stagger: [0, 100, 24],
    numbers: [0, 1, 1],
    progress: [0, 1, 1],
    loginMotion: [0, 1, 1],
  },
  layers: {
    sidebar: [0, 100, 46],
    toolbar: [0, 100, 52],
    card: [0, 100, 35],
    table: [0, 100, 82],
    input: [0, 100, 65],
    overlay: [0, 100, 78],
    pill: [0, 100, 54],
    workspace: [0, 100, 48],
    chart: [0, 100, 45],
    auth: [0, 100, 60],
  },
  reading: {
    ink: [0, 3, 0],
    threshold: [20, 80, 50],
    autoDensity: [0, 1, 1],
    density: [0, 100, 35],
    opaque: [0, 1, 0],
    reduced: [0, 1, 0],
    highContrast: [0, 1, 0],
  },
  quality: { quality: [0, 3, 0], fps: [0, 3, 0], hardware: [0, 1, 1], adaptive: [0, 1, 1] },
} as const;

export type GlassGroup = keyof typeof fields;
export type GlassProfile = { -readonly [G in GlassGroup]: { -readonly [K in keyof (typeof fields)[G]]: number } };
export const glassGroups = Object.keys(fields) as GlassGroup[];
export const glassBounds: Record<GlassGroup, Record<string, readonly [number, number, number]>> = fields;
export const glassNames = glassGroups.map((group) => "--ui-glass-" + group.toLowerCase());
export const hex = (color: number) => "#" + color.toString(16).padStart(6, "0");

export function normalizeGlass(source?: unknown): GlassProfile {
  const profile = {} as GlassProfile;
  for (const group of glassGroups) {
    const input = (source as Record<string, Record<string, unknown>> | undefined)?.[group];
    const values: Record<string, number> = {};
    for (const [name, [min, max, fallback]] of Object.entries(glassBounds[group])) {
      const n = input?.[name];
      values[name] = typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
    }
    Object.assign(profile, { [group]: values });
  }
  for (const tone of [profile.light, profile.dark]) tone.dense = Math.max(tone.thin, tone.dense);
  return profile;
}

export function glassVariables(profile?: GlassProfile) {
  const normalized = normalizeGlass(profile);
  return Object.fromEntries(
    glassGroups.map((group, i) => [glassNames[i], Object.values(normalized[group]).join(" ")]),
  );
}

export function readGlass(variables?: Record<string, string | undefined>): GlassProfile {
  const saved: Record<string, Record<string, number>> = {};
  for (const [i, name] of glassNames.entries()) {
    const raw = variables?.[name];
    if (!raw || raw.length > 128 || !/^\d+( \d+)*$/.test(raw)) continue;
    const tuple = raw.split(" ").map(Number);
    const group = glassGroups[i];
    const keys = Object.keys(fields[group]);
    if (keys.length === tuple.length) saved[group] = Object.fromEntries(keys.map((k, n) => [k, tuple[n]]));
  }
  return normalizeGlass(saved);
}

export function glassPreset(index: number, original: GlassProfile) {
  const { light, dark, optics } = normalizeGlass();
  for (const [tone, old] of [
    [light, original.light],
    [dark, original.dark],
  ]) {
    tone.tint = old.tint;
    tone.opacity = old.opacity;
  }
  switch (index) {
    case 1:
      light.thin = dark.thin = 0;
      light.dense = 8;
      dark.dense = 15;
      break;
    case 2:
      optics.lens = 0;
      Object.assign(light, {
        thin: 42,
        dense: 68,
        blur: 30,
        saturation: 170,
        contrast: 60,
        brightness: 118,
        bevel: 40,
      });
      Object.assign(dark, {
        thin: 24,
        dense: 48,
        blur: 30,
        saturation: 150,
        contrast: 82,
        brightness: 70,
        bevel: 40,
      });
      break;
    case 3:
      Object.assign(optics, { rim: 64, edge: 160, power: 200 });
      light.rimLight = dark.rimLight = 140;
      light.bevel = dark.bevel = 180;
      break;
    case 4:
      Object.assign(light, { thin: 3, dense: 14, saturation: 240 });
      Object.assign(dark, { thin: 12, dense: 30, saturation: 220 });
  }
  const { rim, edge, power, lens } = optics;
  return { ...original, light, dark, optics: { ...original.optics, rim, edge, power, lens } };
}
