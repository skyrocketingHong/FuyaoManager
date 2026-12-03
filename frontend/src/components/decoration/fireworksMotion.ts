// The visual reference is NianBroken/Firework_Simulator. This quiet overlay uses its own drawing and timing.
type Spark = {
  vx: number;
  vy: number;
  life: number;
  color: string;
  glow: number;
};

type Shell = {
  x: number;
  y: number;
  origin: number;
  lift: number;
  sparks: Spark[];
};

const palettes = [
  ["#facc79", "#f6a456", "#fff5d6"],
  ["#ed8aa1", "#ffbca5", "#ffe5dd"],
  ["#90dacc", "#85bae5", "#e6f7ef"],
];

function launch(index: number): Shell {
  const palette = palettes[index % palettes.length];
  const willow = index % palettes.length === 0;
  const count = willow ? 48 : 36;
  const x = 0.27 + (index % 3) * 0.23 + (Math.random() - 0.5) * 0.08;
  return {
    x,
    y: 0.25 + Math.random() * 0.2,
    origin: x + (Math.random() - 0.5) * 0.18,
    lift: 0.8 + Math.random() * 0.32,
    sparks: Array.from({ length: count }, (_, n) => {
      const angle = (n + Math.random() * 0.5) / count * Math.PI * 2;
      const speed = (0.68 + Math.random() * 0.32) * (willow ? 0.88 : 1.12);
      return {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: (willow ? 1.46 : 1.08) + Math.random() * 0.43,
        color: palette[n % palette.length],
        glow: Math.random() * 5,
      };
    }),
  };
}

const launchEvery = 3.6;

export function startFireworks(canvas: HTMLCanvasElement) {
  const doc = canvas.ownerDocument;
  const view = doc.defaultView;
  if (!view || !view.ResizeObserver || !view.matchMedia) return;
  const context = canvas.getContext("2d");
  if (!context) return;
  const ctx = context;
  const reduce = view.matchMedia("(prefers-reduced-motion: reduce)");
  let w = 0;
  let h = 0;
  let previous: number | undefined;
  let frame: number | undefined;
  let paused = false;
  let elapsed = 0;
  let index = 0;
  let shell = launch(index);

  function line(x1: number, y1: number, x2: number, y2: number, color: string, alpha: number, thickness: number) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function paint() {
    ctx.clearRect(0, 0, w, h);
    if (elapsed > launchEvery) {
      elapsed -= launchEvery;
      shell = launch(++index);
    }
    const lift = (progress: number) => 1 - (1 - progress) ** 2;
    const comet = (t: number) => {
      const p = Math.max(0, t) / shell.lift;
      return [w * (shell.origin + (shell.x - shell.origin) * p), h * (0.96 - (0.96 - shell.y) * lift(p))] as const;
    };

    if (elapsed < shell.lift) {
      const [x, y] = comet(elapsed);
      for (let i = 4; i > 0; i--) {
        const [tx, ty] = comet(elapsed - i * 0.045);
        line(tx, ty, x, y, "#e9b363", 0.05 * (5 - i), 1 + i * 0.4);
      }
      line(x, y + 3.5, x, y, "#fff3d4", 0.96, 2);
      return;
    }

    const age = elapsed - shell.lift;
    const radius = Math.min(w, h) * 0.29;
    for (const { vx, vy, life, color, glow } of shell.sparks) {
      if (age >= life) continue;
      const position = (t: number) => {
        const distance = 1 - Math.exp(-2.3 * t);
        return [
          shell.x * w + radius * vx * distance,
          shell.y * h + radius * (vy * distance + 0.23 * t * t),
        ] as const;
      };
      const [x, y] = position(age);
      const [tailX, tailY] = position(Math.max(0, age - (0.11 + glow * 0.013)));
      const light = (1 - age / life) ** 1.35;
      line(tailX, tailY, x, y, color, light * 0.25, 3);
      line(tailX, tailY, x, y, color, light * 0.95, 1);
      if (age > 0.28) {
        const ember = (Math.sin(glow + age * 20) + 1) / 2;
        line(x, y + 1, x, y, "#fff9e8", light * (0.22 + 0.4 * ember), 1.4);
      }
    }
  }

  function tick(time: number) {
    if (previous !== undefined) elapsed += Math.min(time - previous, 40) / 1000;
    previous = time;
    paint();
    frame = view!.requestAnimationFrame(tick);
  }

  function sync() {
    const enabled = !paused && !doc.hidden && !reduce.matches && doc.documentElement.dataset.motionPaused !== "true" && w > 0 && h > 0;
    if (enabled && frame === undefined) {
      canvas.dataset.fireworksReady = "";
      frame = view!.requestAnimationFrame(tick);
    } else if (!enabled && frame !== undefined) {
      view!.cancelAnimationFrame(frame);
      previous = undefined;
      frame = undefined;
      delete canvas.dataset.fireworksReady;
    }
  }

  const resize = new view.ResizeObserver(([entry]) => {
    w = entry.contentRect.width;
    h = entry.contentRect.height;
    const ratio = Math.min(2, view.devicePixelRatio || 1);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = "round";
    sync();
  });
  resize.observe(canvas);
  const preference = new view.MutationObserver(sync);
  preference.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-motion-paused"] });
  doc.addEventListener("visibilitychange", sync);
  reduce.addEventListener("change", sync);
  return {
    pause(value: boolean) { paused = value; sync(); },
    stop() {
      paused = true;
      sync();
      resize.disconnect();
      preference.disconnect();
      doc.removeEventListener("visibilitychange", sync);
      reduce.removeEventListener("change", sync);
    },
  };
}
