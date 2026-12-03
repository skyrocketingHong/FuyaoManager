// The visual reference is NianBroken/Firework_Simulator. This quiet overlay uses its own drawing and timing.
type Spark = {
  vx: number;
  vy: number;
  life: number;
  delay: number;
  color: string;
  phase: number;
};

type Shell = {
  x: number;
  y: number;
  origin: number;
  lift: number;
  drag: number;
  gravity: number;
  trail: number;
  ember: string;
  sparks: Spark[];
};

const bursts = [
  { kind: "willow", count: 48, drag: 1.95, gravity: .36, trail: .32, life: 1.77,
    ember: "#bf7944", colors: ["#ffcb72", "#efaa50", "#ffe4a4"] },
  { kind: "chrysanthemum", count: 40, drag: 2.65, gravity: .17, trail: .16, life: 1.27,
    ember: "#ab655b", colors: ["#f58c95", "#f5ba8a", "#ffdec2"] },
  { kind: "ring", count: 38, drag: 2.88, gravity: .12, trail: .115, life: 1.32,
    ember: "#ae8065", colors: ["#83dcc2", "#7abbd5", "#ffd992"] },
] as const;

function launch(index: number): Shell {
  const burst = bursts[index % bursts.length];
  const x = .27 + index % 3 * .23 + (Math.random() - .5) * .075;
  const rotation = Math.random() * Math.PI * 2;
  const sparks = Array.from({ length: burst.count }, (_, n) => {
    let angle: number, vx: number, vy: number, color: string;
    let delay = Math.random() * .035;
    if (burst.kind === "willow") {
      // Four nearby filaments leave each crown branch, then bend into longer falling trails.
      angle = rotation + (Math.floor(n / 4) + (n % 4) * .065) * Math.PI * 2 / 12;
      const speed = .70 + (n % 4) * .095 + Math.random() * .025;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed * .94;
      color = burst.colors[n % 3];
    } else if (burst.kind === "chrysanthemum") {
      const outer = n < 24;
      angle = rotation + (outer ? n / 24 : (n - 24 + .5) / 16) * Math.PI * 2;
      const speed = (outer ? 1.01 : .55) + Math.random() * .065;
      vx = Math.cos(angle) * speed;
      vy = Math.sin(angle) * speed;
      if (!outer) delay += .11;
      color = outer ? burst.colors[n % 2] : burst.colors[2];
    } else {
      const rim = n < 28;
      angle = rotation + (rim ? n / 28 : (n - 28) / 10) * Math.PI * 2;
      // A foreshortened, tilted ring surrounds a small warm burst.
      const a = Math.cos(angle) * (rim ? 1.07 : .36);
      const b = Math.sin(angle) * (rim ? .39 : .36);
      vx = a * .94 + b * .34;
      vy = b * .94 - a * .34;
      color = rim ? burst.colors[n % 2] : burst.colors[2];
    }
    return { vx, vy, delay, color, life: burst.life * (.85 + Math.random() * .18), phase: Math.random() * Math.PI * 2 };
  });
  return { x, y: .35 + Math.random() * .1, origin: x + (Math.random() - .5) * .18,
    lift: .8 + Math.random() * .32, drag: burst.drag, gravity: burst.gravity, trail: burst.trail, ember: burst.ember, sparks };
}

const launchEvery = 3.6;
const coreColors = ["#fff5dc", "#ffebc1", "#ffdc9b", "#f4bd7a", "#dca16a", "#c18358"];

const glowTile = 24;

function makeGlowAtlas(doc: Document) {
  const atlas = doc.createElement("canvas");
  atlas.width = glowTile * coreColors.length;
  atlas.height = glowTile * bursts.length;
  const brush = atlas.getContext("2d");
  if (!brush) return;
  for (let row = 0; row < bursts.length; row++) {
    for (let stage = 0; stage < coreColors.length; stage++) {
      const left = stage * glowTile, top = row * glowTile;
      const x = left + glowTile / 2, y = top + glowTile / 2;
      const halo = stage < 3 ? bursts[row].colors[0] : bursts[row].ember;
      const glow = brush.createRadialGradient(x, y, 0, x, y, glowTile / 2);
      glow.addColorStop(0, coreColors[stage]);
      glow.addColorStop(.14, coreColors[stage]);
      glow.addColorStop(.30, halo + "d9");
      glow.addColorStop(.58, halo + "4a");
      glow.addColorStop(1, halo + "00");
      brush.fillStyle = glow;
      brush.fillRect(left, top, glowTile, glowTile);
    }
  }
  return atlas;
}

export function startFireworks(canvas: HTMLCanvasElement) {
  const doc = canvas.ownerDocument;
  const view = doc.defaultView;
  if (!view || !view.ResizeObserver || !view.matchMedia) return;
  const context = canvas.getContext("2d");
  if (!context) return;
  const ctx = context;
  const glows = makeGlowAtlas(doc);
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
    const radius = Math.min(w, h) * .29;
    const cx = shell.x * w, cy = shell.y * h;
    if (age < .16) {
      const core = (1 - age / .16) ** 2;
      line(cx, cy - .5, cx, cy + .5, "#ffd89a", .24 * core, 9);
      line(cx, cy - .3, cx, cy + .3, "#fff6db", .91 * core, 3.2);
    }
    for (const spark of shell.sparks) {
      const t = age - spark.delay;
      if (t < 0 || t >= spark.life) continue;
      const phase = t / spark.life;
      const tail = Math.max(0, t - shell.trail);
      const mid = .5 * (t + tail);
      const drag = shell.drag, gravity = shell.gravity;
      const dist = 1 - Math.exp(-drag * t), midDist = 1 - Math.exp(-drag * mid), tailDist = 1 - Math.exp(-drag * tail);
      const dx = radius * spark.vx, dy = radius * spark.vy, drop = radius * gravity;
      const x = cx + dx * dist, y = cy + dy * dist + drop * t * t;
      const mx = cx + dx * midDist, my = cy + dy * midDist + drop * mid * mid;
      const fade = (1 - phase) ** 1.15;
      // The white head cools first. The last visible mark is the finer, warm trailing ember.
      line(cx + dx * tailDist, cy + dy * tailDist + drop * tail * tail, mx, my, shell.ember, .65 * fade, 1.0);
      line(mx, my, x, y, spark.color, .98 * fade * (1 - phase * .6), 1.35 - phase * .55);
      const molten = Math.max(0, 1 - phase * 1.45);
      const shimmer = Math.max(0, (phase - .50) * 2) * (.5 + .5 * Math.sin(spark.phase + t * 13));
      const light = (1 - phase) ** .72 * (1 - .48 * shimmer);
      if (light < .02) continue;
      const stage = Math.floor(phase * coreColors.length);
      if (glows) {
        const size = 3.6 + molten * 5.8;
        ctx.globalAlpha = light;
        ctx.drawImage(glows, stage * glowTile, index % bursts.length * glowTile, glowTile, glowTile,
          x - size / 2, y - size / 2, size, size);
      } else line(x, y - .24, x, y + .24, coreColors[stage], light, 1.25 + molten * .8);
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
