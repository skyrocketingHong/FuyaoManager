import { afterEach, expect, it, vi } from "vitest";
import { liveLoginLens, paintWaveField } from "../src/motion/loginLens";

const front = { ox: 200.5, oy: 10.5, tilt: 0, spine: 0, radius: 100, squash: 1,
  swell: 0, energy: 1, gravity: 0, time: 0.7 };
const style = { amplitude: 34, lensWidth: 150, blurBehind: 240, blurAhead: 90, blur: 18 };
const image = (width: number, height: number) =>
  ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) as ImageData;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("reveals only swept pixels, displaces both sides towards the origin and clears the lens on handoff", () => {
  const mask = image(401, 21), map = image(401, 21);
  const at = (x: number) => (10 * mask.width + x) * 4;
  paintWaveField(front, style, mask.width, mask.height, mask, map, 1);
  expect([0, 100, 200, 300, 400].map(x => mask.data[at(x) + 3])).toEqual([255, 128, 0, 128, 255]);
  expect(map.data[at(100)]).toBeGreaterThan(128);
  expect(map.data[at(300)]).toBeLessThan(128);
  expect(map.data[at(300) + 1]).toBe(128);
  expect(map.data[at(300) + 2]).toBe(255);
  expect(map.data[at(400) + 2]).toBeLessThan(100);
  paintWaveField({ ...front, radius: 332 }, style, mask.width, mask.height, mask, map, 1);
  expect(map.data[at(100)]).toBeLessThan(128);
  expect(map.data[at(300)]).toBeGreaterThan(128);
  paintWaveField({ ...front, radius: 400 }, style, mask.width, mask.height, mask, map, 0);
  expect(mask.data.every(value => value === 0)).toBe(true);
  expect(Array.from(map.data.slice(0, 4))).toEqual([128, 128, 0, 255]);
});

it.each(["early", "late", "none", "missing-source", "backdrop"])("keeps the live destination and restores its filter with %s frame mounting", (timing) => {
  vi.stubGlobal("SVGFEDisplacementMapElement", class {});
  const backdrop = timing === "backdrop";
  if (backdrop) {
    vi.stubGlobal("CSS", { supports: () => true });
    vi.stubGlobal("navigator", { userAgent: "Chrome/140" });
  }
  const ctx = { createImageData: image, drawImage: vi.fn(), putImageData: vi.fn(), globalCompositeOperation: "" };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AA==");
  const host = document.createElement("div");
  const canvas = document.createElement("canvas");
  const root = document.createElement("main");
  const frame = document.createElement("iframe");
  root.getBoundingClientRect = () => new DOMRect(0, -80, 800, 2400);
  root.style.filter = "grayscale(1)";
  if (timing === "early" || backdrop) root.append(frame);
  host.append(canvas);
  document.body.append(root, host);
  const source = timing !== "missing-source";
  const lens = liveLoginLens(host, canvas, root, source)!;
  lens.update(front, style, 800, 600, 1, 1, false);
  expect(host.querySelector("feImage")?.getAttribute("height")).toBe("600");
  expect(host.querySelector("feImage")?.getAttribute("y")).toBe(backdrop ? "0" : "80");
  const first = root.style.filter;
  if (backdrop) {
    expect(first).toBe("grayscale(1)");
    expect(host.style.backdropFilter).toContain("url(");
  } else {
    expect(first).toContain("grayscale(1) url(");
  }
  if (timing === "late") root.append(frame);
  lens.update({ ...front, radius: 260 }, style, 800, 600, 1, 1, false);
  expect(root.style.filter).toBe(first);
  expect(host.querySelector("feDisplacementMap")?.getAttribute("scale")).toBe("128");
  expect(ctx.drawImage.mock.calls.map(([item]) => item instanceof HTMLCanvasElement)).toEqual(source ? [true,true,true,true] : []);
  expect(ctx.globalCompositeOperation).toBe(source ? "destination-in" : "");
  lens.update({ ...front, radius: 1300 }, style, 800, 600, 1, 0.5, true);
  expect(host.querySelectorAll("canvas")).toHaveLength(1);
  lens.dispose();
  expect(root.style.filter).toBe("grayscale(1)");
  expect(host.style.backdropFilter || "").toBe("");
  expect(host.querySelector("svg")).toBeNull();
});
