import { isLensSupported } from "../theme/skins/liquid-glass/glasswork/lens.js";

// Vertical field adapted from distortion-waves 0.1.0 (MIT, see NOTICE.md).
// Coordinates are in the renderer's points. Only synthetic geometry leaves this
// function. Neither the workspace nor its isolated frames are read into JS.
export type LensFront = {
  ox: number; oy: number; tilt: number; spine: number; radius: number; squash: number;
  swell: number; energy: number; gravity: number; time: number;
};
export type LensStyle = { amplitude: number; lensWidth: number; blurBehind: number; blurAhead: number; blur: number };

const coverZone = 60;
const range = 64;

export function paintWaveField(
  front: LensFront, style: LensStyle, width: number, height: number,
  mask: ImageData, map: ImageData | undefined, strength: number,
) {
  const { ox, oy, tilt, spine, radius, squash, swell, time, energy, gravity } = front;
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  const dx = width / mask.width, dy = height / mask.height;
  for (let row = 0, i = 0; row < mask.height; row++) {
    const y = (row + 0.5) * dy - oy;
    for (let col = 0; col < mask.width; col++, i += 4) {
      const x = (col + 0.5) * dx - ox;
      const mx = (cos * x + sin * y) * squash;
      const vx = Math.max(Math.abs(mx) - spine, 0);
      const vy = cos * y - sin * x;
      const len = Math.max(Math.sqrt(vx * vx + vy * vy), 0.001);
      const gx = Math.sign(mx) * vx * squash;
      const norm = Math.max(Math.sqrt(gx * gx + vy * vy), 0.001 * len);
      const s = mx * 0.0058;
      const bend = 0.62 * Math.sin(s + time * 1.1) + 0.38 * Math.sin(s * 2.1 - time * 1.5 + 1.7);
      const d = (len - radius) * len / norm + swell * bend;
      const t = Math.min(1, Math.max(0, 0.5 + d / (2 * coverZone)));
      mask.data[i + 3] = 255 * t * t * (3 - 2 * t);
      if (!map) continue;
      const u = d / (style.lensWidth * (d > 0 ? 0.85 : 1.5));
      // A short, weaker return lobe follows the crest. Keep edges legible
      // while the live screen is bending, including thin table rules.
      const echo = (d + style.lensWidth * 1.55) / (style.lensWidth * .58);
      const lift = -energy * style.amplitude * (Math.exp(-u * u) - .42 * Math.exp(-echo * echo)) / norm;
      const r = Math.max(1, Math.sqrt(x * x + y * y));
      const pull = gravity * Math.exp(-r / 900) / r;
      const blur = d / (d > 0 ? style.blurAhead : style.blurBehind);
      const gain = 127 * strength / range;
      map.data[i] = 128 + gain * ((cos * gx - sin * vy) * lift + x * pull);
      map.data[i + 1] = 128 + gain * ((sin * gx + cos * vy) * lift + y * pull);
      map.data[i + 2] = 255 * strength * energy * Math.exp(-blur * blur);
      map.data[i + 3] = 255;
    }
  }
}

let nextFilter = 0;
function element<K extends keyof SVGElementTagNameMap>(parent: Element, name: K, attrs: Record<string, string>) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.appendChild(node);
  return node;
}

// The browser applies the displacement to the already composited document.
// Red and green encode offsets, blue controls progressive blur. A neutral
// background keeps the page visible while a map is decoding or blocked by CSP.
function destinationLens(host: HTMLElement, root: HTMLElement) {
  if (typeof SVGFEDisplacementMapElement === "undefined" || root.contains(host)) return;
  const id = "login-wave-" + ++nextFilter;
  const svg = element(host, "svg", { width: "0", height: "0", "aria-hidden": "true" });
  const filter = element(svg, "filter", { id, x: "0", y: "0", width: "100%", height: "100%", "color-interpolation-filters": "sRGB" });
  const image = element(filter, "feImage", { preserveAspectRatio: "none", result: "field" });
  element(filter, "feFlood", { "flood-color": "#808000", result: "neutral" });
  const merge = element(filter, "feMerge", { result: "map" });
  element(merge, "feMergeNode", { in: "neutral" });
  element(merge, "feMergeNode", { in: "field" });
  element(filter, "feColorMatrix", { in: "map", values: "0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0", result: "weight" });
  const blur = element(filter, "feGaussianBlur", { in: "SourceGraphic", edgeMode: "duplicate", result: "blur" });
  element(filter, "feComposite", { in: "blur", in2: "weight", operator: "in", result: "soft" });
  element(filter, "feComposite", { in: "soft", in2: "SourceGraphic", operator: "over", result: "screen" });
  const displacement = element(filter, "feDisplacementMap", {
    in: "screen", in2: "map", xChannelSelector: "R", yChannelSelector: "G",
  });
  // Chromium composites sandboxed frames outside an ancestor's SVG filter.
  // The overlay sees the entire viewport, including those frame surfaces.
  const backdrop = isLensSupported();
  const target = backdrop ? host : root;
  const property = backdrop ? "backdropFilter" : "filter";
  const previous = target.style[property];
  const style = getComputedStyle(target)[property];
  const effect = (style && style !== "none" ? style + " " : "") + "url(#" + id + ")";
  let applied: string | undefined;
  let viewport = "";
  return {
    update(map: HTMLCanvasElement, scale: number, radius: number, width: number, height: number) {
      // An authenticated shell can grow many screens tall. Map the field to
      // the viewport in CSS pixels instead of stretching it over the full page.
      const key = [width, height, window.scrollX, window.scrollY].join("/");
      if (key !== viewport) {
        const rect = target.getBoundingClientRect();
        image.setAttribute("x", String(-rect.left));
        image.setAttribute("y", String(-rect.top));
        image.setAttribute("width", String(Math.round(width * scale)));
        image.setAttribute("height", String(Math.round(height * scale)));
        viewport = key;
      }
      image.setAttribute("href", map.toDataURL());
      displacement.setAttribute("scale", String(2 * range * scale));
      blur.setAttribute("stdDeviation", String(radius * scale / 5));
      if (!applied) {
        target.style[property] = effect;
        applied = target.style[property];
      }
    },
    dispose() {
      if (applied && target.style[property] === applied) target.style[property] = previous;
      svg.remove();
    },
  };
}

export function liveLoginLens(host: HTMLElement, canvas: HTMLCanvasElement, root?: HTMLElement, showSource = true) {
  const layer = document.createElement("canvas");
  const context = layer.getContext?.("2d");
  const field = document.createElement("canvas");
  const pixels = field.getContext?.("2d");
  if (!context || !pixels) return;
  layer.style.cssText = canvas.style.cssText;
  if (showSource) host.insertBefore(layer, canvas);
  let lens = root && destinationLens(host, root);
  let mask: ImageData;
  let map: ImageData | undefined;
  return {
    update(front: LensFront, style: LensStyle, width: number, height: number, scale: number, strength: number, cleared: boolean) {
      if (layer.width !== canvas.width || layer.height !== canvas.height || !mask) {
        layer.width = canvas.width;
        layer.height = canvas.height;
        // Bound CPU work independent of screen DPR, including ultra-wide displays.
        const step = Math.max(6, width / 192, height / 192);
        field.width = Math.ceil(width / step);
        field.height = Math.ceil(height / step);
        mask = pixels.createImageData(field.width, field.height);
        map = lens && pixels.createImageData(field.width, field.height);
      }
      paintWaveField(front, style, width, height, mask, map, strength);
      if (cleared || !showSource) layer.remove();
      else {
        if (!layer.parentNode) host.insertBefore(layer, canvas);
        pixels.putImageData(mask, 0, 0);
        context.globalCompositeOperation = "copy";
        context.drawImage(canvas, 0, 0);
        context.globalCompositeOperation = "destination-in";
        context.drawImage(field, 0, 0, layer.width, layer.height);
      }
      if (map && lens) {
        try {
          pixels.putImageData(map, 0, 0);
          lens.update(field, scale, style.blur, width, height);
        } catch {
          lens.dispose();
          lens = undefined;
          map = undefined;
        }
      }
    },
    dispose() { layer.remove(); lens?.dispose(); },
  };
}
