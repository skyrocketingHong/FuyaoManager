/** Fixed grid tracks include the gaps between occupied rows. */
export function cardRows(contentHeight: number, unit = 84, gap = 12): number {
  if (!Number.isFinite(contentHeight) || contentHeight <= 0) return 2;
  return Math.max(2, Math.ceil((contentHeight + gap) / (unit + gap)));
}
