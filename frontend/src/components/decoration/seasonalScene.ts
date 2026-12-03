export type SeasonalEffect = "spring-blossoms" | "summer-pond" | "autumn-leaves";

export function isSeasonalEffect(id: string): id is SeasonalEffect {
  return id === "spring-blossoms" || id === "summer-pond" || id === "autumn-leaves";
}

// Ordered from submerged ripples to the animals standing or flying over the bank.
const bankFrames = [
  ["still", 0], ["base", 1], ["ripples", 4], ["leaves", 2], ["flowers", 3],
  ["splash", 8], ["splash-return", 8], ["frog", 5], ["frog-air", 9],
] as const;

function picture(doc: Document, src: string, className: string) {
  const img = doc.createElement("img");
  img.className = className;
  img.alt = "";
  img.draggable = false;
  img.src = src;
  return img;
}

function frame(src: string, index: number, width: number, height: number) {
  return index === 0 ? src : `${src}#svgView(viewBox(${index * width},0,${width},${height}))`;
}

function random(low: number, high: number) {
  return low + Math.random() * (high - low);
}

// src comes from the bundled illustration registry, or the robot's verified SVG archive.
export function createSeasonalScene(doc: Document, effect: SeasonalEffect, src: string) {
  const stage = doc.createElement("div");
  stage.setAttribute("aria-hidden", "true");
  if (effect === "summer-pond") {
    stage.className = "season-pond";
    const layer = (name: string, index: number) => {
      const img = picture(doc, frame(src, index, 1200, 150), `pond-${name}`);
      img.hidden = name !== "still";
      return img;
    };
    for (const side of ["left", "right"]) {
      const bank = doc.createElement("div");
      bank.className = `pond-bank pond-${side}`;
      for (const [name, index] of bankFrames) bank.append(layer(name, index));
      const flight = doc.createElement("span");
      flight.className = "pond-flight";
      flight.append(layer("wings", 7), layer("dragonfly", 6));
      bank.append(flight);
      stage.append(bank);
    }
    return stage;
  }

  stage.className = `season-fall ${effect}`;
  const spring = effect === "spring-blossoms";
  // Sparse whole blossoms among loose petals, or little osmanthus flowers among larger maple leaves.
  const variants = spring ? [0, 1, 2, 0, 1, 1, 3, 0] : [0, 2, 3, 1, 2, 0, 1, 2];
  for (let i = 0; i < 4; i++) {
    stage.style.setProperty(`--season-art-${i}`, `url("${frame(src, i, 64, 64)}")`);
  }
  const count = spring ? 32 : 28;
  for (let i = 0; i < count; i++) {
    const particle = doc.createElement("span");
    const sway = doc.createElement("span");
    const face = doc.createElement("span");
    const variant = variants[i % variants.length];
    const near = Math.random();
    const wholeFlower = spring && variant >= 2;
    const maple = !spring && variant <= 1;
    const diameter = maple ? 18 + near * 20 : wholeFlower ? 14 + near * 13 : 9 + near * 11;
    const fall = (spring ? 24 : 21) - near * 5 + random(-2.5, 2.5);
    const swing = random(4.8, 8.9);
    const turn = (maple ? 7 : 4) + random(0.6, 4.6);
    particle.className = "season-particle";
    if (wholeFlower || (!spring && !maple)) particle.classList.add("season-floret");
    sway.className = "season-sway";
    face.className = "season-face";
    // Interleaved lanes keep coverage across the screen when the narrow layout hides every second particle.
    particle.style.left = `${((i * 13 % count) + random(.08, .92)) / count * 100}%`;
    particle.style.width = `${diameter.toFixed(2)}px`;
    particle.style.opacity = (.48 + near * .50).toFixed(2);
    particle.style.setProperty("--season-travel", `${random(-8, 10).toFixed(2)}vw`);
    particle.style.setProperty("--season-sway", `${(random(.7, 1.6) * diameter * (wholeFlower ? .72 : 1)).toFixed(2)}px`);
    particle.style.setProperty("--season-tilt", `${Math.round(random(-60, 60))}deg`);
    particle.style.setProperty("--season-face", `var(--season-art-${variant})`);
    particle.style.animationDuration = `${fall.toFixed(2)}s`;
    particle.style.animationDelay = `${(-fall * random(0, 1)).toFixed(2)}s`;
    sway.style.animationDuration = `${swing.toFixed(2)}s`;
    sway.style.animationDelay = `${(-swing * random(0, 1)).toFixed(2)}s`;
    face.style.animationDuration = `${turn.toFixed(2)}s`;
    face.style.animationDelay = `${(-turn * random(0, 1)).toFixed(2)}s`;
    if (i % 3 === 0) face.style.animationDirection = "reverse";
    sway.append(face);
    particle.append(sway);
    stage.append(particle);
  }
  return stage;
}
