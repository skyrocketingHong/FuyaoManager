import { Temporal } from "./temporal";

// 公历的年度范围、重复名称、星期名称与日期解析，取自 FuyaoDecorations 的 calendar
// 模块，供平台内的周期规则与排班直接调用。
export const calendarYearLimits = { min: 1901, max: 2100 } as const;

export const calendarRepeatLabels = {
  once: "不重复",
  daily: "每天",
  weekly: "每周",
  monthly: "每月",
  yearly: "每年",
} as const;

export const weekdayLabels = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;

const fullDate = /^(\d{4})-(.+)$/;
const monthDay = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** 解析一个实际日期：start 为 YYYY-MM-DD，或省略年份的 MM-DD 并由 year 指定年份。不存在的日期不滚动到相邻日期。 */
export function calendarStartDate(start: string | undefined, year?: number): Temporal.PlainDate | undefined {
  if (!start) return;
  const full = fullDate.exec(start);
  const pattern = full?.[2] ?? start;
  const targetYear = year ?? Number(full?.[1]);
  if (!Number.isInteger(targetYear) || targetYear < 1 || targetYear > 9999) return;
  const parts = monthDay.exec(pattern);
  if (!parts) return;
  try {
    return Temporal.PlainDate.from({ year: targetYear, month: Number(parts[1]), day: Number(parts[2]) }, { overflow: "reject" });
  } catch {
    // 该年没有这个日期。
  }
}
