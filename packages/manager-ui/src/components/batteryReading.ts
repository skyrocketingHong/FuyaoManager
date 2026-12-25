export function batteryReading(value: number | null | undefined) {
  const percent = typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
  return {
    percent,
    text: percent === null ? "—" : `${Number(percent.toFixed(1))}%`,
    level: percent === null ? undefined : percent < 20 ? "low" : percent < 50 ? "mid" : "high",
  } as const;
}
