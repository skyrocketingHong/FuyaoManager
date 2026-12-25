// The wire budget is in UTF-16 units, display width is in pixels. Neither may split a grapheme.
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

export function fitMiddle(text: string, limit: number, width: (value: string) => number, grouped = false) {
  if (width(text) <= limit) return text;
  if (!segmenter || limit <= 0) return "";
  const parts = grouped && /^[0-9a-f]+$/i.test(text)
    ? text.match(/.{1,4}/g)!
    : grouped && /^[\da-z]+(?:[. :\-]+[\da-z]+)+$/i.test(text)
      ? text.split(/[. :\-]+/)
      : Array.from(segmenter.segment(text), part => part.segment);
  const offsets = [0];
  for (const part of parts) {
    const start = text.indexOf(part, offsets.at(-1)!);
    offsets.push(start + part.length);
  }
  // Keep a version even if the common suffix (for example "-final.pdf") fills the end.
  const version = !grouped && text.match(/(?:^|[-_. ])(v[0-9]+(?:[.][0-9]+)*)(?=[-_. ])/i);
  const extension = version && text.match(/[.][a-z0-9]{1,10}$/i)?.[0];
  // Prefer the last folder/file, domain, version or sequence number over a common prefix.
  let lo = 2, hi = parts.length - 1, result = "";
  while (lo <= hi) {
    const keep = (lo + hi) >>> 1;
    const left = Math.max(1, Math.floor(keep * (grouped ? 0.5 : 0.35)));
    const right = parts.length - keep + left;
    const tail = offsets[right + 1] - parts[right].length;
    const candidate = text.slice(0, offsets[left]) + "…" + text.slice(tail);
    if (width(candidate) <= limit) {
      result = candidate;
      lo = keep + 1;
    } else hi = keep - 1;
  }
  if (!grouped) {
    const folder = text.match(/[^/\\]+[/\\][^/\\]+$/)?.[0];
    const base = text.match(/[/\\]([^/\\]+)$/)?.[1];
    const domain = text.match(/@[^@\s]+$/)?.[0];
    for (const suffix of [domain, folder, base]) {
      if (!suffix || suffix === text) continue;
      if (result.endsWith(suffix)) return result;
      const stop = text.length - suffix.length;
      if (offsets.indexOf(stop) < 2 || width(parts[0] + "…" + suffix) > limit) continue;
      let first = 1, last = offsets.indexOf(stop) - 1;
      while (first < last) {
        const mid = Math.ceil((first + last) / 2);
        if (width(text.slice(0, offsets[mid]) + "…" + suffix) <= limit) first = mid;
        else last = mid - 1;
      }
      return text.slice(0, offsets[first]) + "…" + suffix;
    }
  }
  if (version && extension && !result.includes(version[1])) {
    const ending = "…" + version[1] + "…" + extension;
    let prefix = "";
    for (const part of parts) {
      if (width(prefix + part + ending) > limit || prefix.length >= version.index!) break;
      prefix += part;
    }
    if (width(prefix + ending) <= limit) return prefix + ending;
    // At this size the version and extension matter more than the common prefix.
    if (width("…" + version[1] + extension) <= limit) return "…" + version[1] + extension;
    return "";
  }
  return result;
}

export function boundedLabel(text: string, limit: number) {
  if (text.length <= limit) return text;
  if (limit < 1) return "";
  if (!segmenter) return "…";
  // Inspect just the two boundaries even for very long device labels.
  const segments = segmenter.segment(text);
  const prefix = Math.ceil((limit - 1) / 3);
  const head = segments.containing(prefix)?.index ?? 0;
  const tail = segments.containing(text.length - (limit - head - 1) - 1);
  return text.slice(0, head) + "…" + (tail ? text.slice(tail.index + tail.segment.length) : "");
}

export function previewText(text: string, limit: number) {
  if (text.length <= limit) return text;
  if (!segmenter) return "…";
  let end = 0;
  for (const { index, segment } of segmenter.segment(text)) {
    if (index + segment.length >= limit) break;
    end = index + segment.length;
  }
  return text.slice(0, end) + "…";
}

let canvas: CanvasRenderingContext2D | null;
export function fitIdentifier(text: string, width: number, style: CSSStyleDeclaration, grouped = false) {
  canvas ??= document.createElement("canvas").getContext("2d");
  if (!canvas) return "";
  canvas.font = style.font || [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ");
  canvas.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
  return fitMiddle(text, width, value => canvas!.measureText(value).width, grouped);
}
