import { calendarRepeatLabels, calendarStartDate, calendarYearLimits, weekdayLabels } from "./calendar";
import { Temporal } from "./temporal";

/** 可取“每”的周期单位，省略即每一；编辑过程中空数组表示尚未选择。 */
export const recurrenceUnits = ["years", "months", "days", "weekdays", "hours", "minutes"] as const;
export type RecurrenceUnit = (typeof recurrenceUnits)[number];
type RecurrenceField = RecurrenceUnit | "second";

/** 年、月、日、星期、时、分各命中一组确定值，秒取单个值；六项同时命中的当地时刻触发。 */
export type RecurrenceRule = { [unit in RecurrenceUnit]?: number[] } & { second?: number };

export const recurrenceLimits = {
  years: calendarYearLimits,
  months: { min: 1, max: 12 },
  days: { min: 1, max: 31 },
  weekdays: { min: 1, max: 7 },
  hours: { min: 0, max: 23 },
  minutes: { min: 0, max: 59 },
  second: { min: 0, max: 59 },
  rules: 20,
  length: 2000,
} as const;

const fieldOrder: RecurrenceField[] = [...recurrenceUnits, "second"];
const unitName: Record<RecurrenceField, string> = {
  years: "年份", months: "月份", days: "日期", weekdays: "星期", hours: "小时", minutes: "分钟", second: "秒",
};
const pad = (value: number) => String(value).padStart(2, "0");
const ascending = (values: number[]) => values.slice().sort((a, b) => a - b);
const join = (values: number[]) => values.join("、");
const hit = (values: number[] | undefined, value: number) => values === undefined || values.includes(value);
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const isField = (value: string): value is RecurrenceField => (fieldOrder as string[]).includes(value);
const allMonths = Array.from({ length: 12 }, (_, index) => index + 1);

/** 读取 {"rules":[…]}。不是该结构，或含未知字段与越界取值时返回 undefined；空数组留给编辑过程。 */
export function readRecurrenceRules(value: unknown): RecurrenceRule[] | undefined {
  if (typeof value !== "string" || value.length > recurrenceLimits.length) return;
  try {
    const schedule: unknown = JSON.parse(value);
    if (!isRecord(schedule) || Object.keys(schedule).length !== 1 || !Array.isArray(schedule.rules) ||
        !schedule.rules.length || schedule.rules.length > recurrenceLimits.rules) return;
    const rules: RecurrenceRule[] = [];
    for (const entry of schedule.rules) {
      if (!isRecord(entry)) return;
      const rule: RecurrenceRule = {};
      for (const [field, raw] of Object.entries(entry)) {
        if (!isField(field)) return;
        let items: unknown[];
        if (field === "second") items = [raw];
        else if (Array.isArray(raw)) items = raw;
        else return;
        if (!items.every((item) => typeof item === "number" && Number.isInteger(item) &&
            item >= recurrenceLimits[field].min && item <= recurrenceLimits[field].max)) return;
        Object.assign(rule, { [field]: raw });
      }
      rules.push(rule);
    }
    return rules;
  } catch {
    return;
  }
}

/** 一条尚未选择时、分的新规则。 */
export function newRecurrenceRule(): RecurrenceRule {
  return { hours: [], minutes: [] };
}

/** 按传入顺序输出；canonical 时各单位的取值升序去重。字段顺序与后端回写一致，0 秒不输出。 */
export function serializeRecurrenceRules(rules: RecurrenceRule[], { canonical = false } = {}): string {
  const entry = (rule: RecurrenceRule) => Object.fromEntries([
    ...recurrenceUnits.flatMap((unit) => {
      const values = rule[unit];
      return values === undefined ? [] : [[unit, canonical ? [...new Set(values)].sort((a, b) => a - b) : values]];
    }),
    ...(rule.second ? [["second", rule.second]] : []),
  ]);
  return JSON.stringify({ rules: rules.map(entry) });
}

/** 所选年、月、日与星期在年度范围内至少出现一次。 */
export function recurrenceRuleOccurs(rule: RecurrenceRule): boolean {
  const years = rule.years?.length ? rule.years
    : Array.from({ length: calendarYearLimits.max - calendarYearLimits.min + 1 }, (_, index) => calendarYearLimits.min + index);
  const months = rule.months?.length ? rule.months : allMonths;
  for (const year of years) {
    for (const month of months) {
      const days = rule.days?.length ? rule.days
        : Array.from({ length: Temporal.PlainYearMonth.from({ year, month }).daysInMonth }, (_, index) => index + 1);
      for (const day of days) {
        const date = calendarStartDate(`${pad(month)}-${pad(day)}`, year);
        if (date && (!rule.weekdays?.length || rule.weekdays.includes(date.dayOfWeek))) return true;
      }
    }
  }
  return false;
}

/** 返回第一条阻止保存的问题；空字符串表示规则可以保存。 */
export function recurrenceRulesProblem(rules: RecurrenceRule[]): string {
  if (!rules.length) return "请至少添加一条规则。";
  if (rules.length > recurrenceLimits.rules) return `规则最多 ${recurrenceLimits.rules} 条。`;
  const seen = new Map<string, number>();
  for (const [index, rule] of rules.entries()) {
    const name = `规则 ${index + 1}`;
    const unselected = recurrenceUnits.filter((unit) => rule[unit] !== undefined && !rule[unit]!.length);
    if (unselected.length) return `${name} 尚未选择${unselected.map((unit) => unitName[unit]).join("、")}。`;
    if (!recurrenceUnits.some((unit) => rule[unit] !== undefined)) return `${name} 未限定任何时间单位。`;
    if (recurrenceUnits.some((unit) => rule[unit] !== undefined && new Set(rule[unit]).size !== rule[unit]!.length)) {
      return `${name} 的取值重复。`;
    }
    if (!recurrenceRuleOccurs(rule)) return `${name} 的日期与星期组合不会出现。`;
    const key = serializeRecurrenceRules([rule], { canonical: true });
    if (seen.has(key)) return `${name} 与规则 ${seen.get(key)! + 1} 重复。`;
    seen.set(key, index);
  }
  return serializeRecurrenceRules(rules, { canonical: true }).length > recurrenceLimits.length
    ? "规则过多或过长，请减少后再保存。" : "";
}

export function matchesRecurrenceDate(rule: RecurrenceRule, date: Temporal.PlainDate | Temporal.PlainDateTime): boolean {
  return hit(rule.years, date.year) && hit(rule.months, date.month) && hit(rule.days, date.day) && hit(rule.weekdays, date.dayOfWeek);
}

/** 当地时刻的年、月、日、星期、时、分、秒是否命中任一规则。 */
export function matchesRecurrence(rules: RecurrenceRule | RecurrenceRule[], at: Temporal.PlainDateTime): boolean {
  return (Array.isArray(rules) ? rules : [rules]).some((rule) =>
    matchesRecurrenceDate(rule, at) &&
    hit(rule.hours, at.hour) && hit(rule.minutes, at.minute) && (rule.second ?? 0) === at.second);
}

/** after 之后（含）最早的触发时刻；年度范围内没有则为 undefined。 */
export function nextRecurrence(rules: RecurrenceRule | RecurrenceRule[], after: Temporal.PlainDateTime): Temporal.PlainDateTime | undefined {
  const found = (Array.isArray(rules) ? rules : [rules]).flatMap((rule) => {
    const next = nextRuleOccurrence(rule, after);
    return next ? [next] : [];
  });
  return found.sort(Temporal.PlainDateTime.compare)[0];
}

function nextRuleOccurrence(rule: RecurrenceRule, after: Temporal.PlainDateTime): Temporal.PlainDateTime | undefined {
  // 闰日每 4 年一遇，其星期在 28 年内轮遍七天；此后仍未出现即不再触发。
  const last = rule.years?.length ? Math.max(...rule.years) : Math.min(calendarYearLimits.max, after.year + 27);
  for (let year = after.year; year <= last; year++) {
    if (rule.years?.length && !rule.years.includes(year)) continue;
    for (const month of rule.months?.length ? ascending(rule.months) : allMonths) {
      const days = rule.days?.length ? rule.days
        : Array.from({ length: Temporal.PlainYearMonth.from({ year, month }).daysInMonth }, (_, index) => index + 1);
      for (const day of ascending(days)) {
        const date = calendarStartDate(`${pad(month)}-${pad(day)}`, year);
        if (!date || rule.weekdays?.length && !rule.weekdays.includes(date.dayOfWeek)) continue;
        for (const hour of ascending(rule.hours ?? [])) {
          for (const minute of ascending(rule.minutes ?? [])) {
            const at = date.toPlainDateTime({ hour, minute, second: rule.second ?? 0 });
            if (Temporal.PlainDateTime.compare(at, after) >= 0) return at;
          }
        }
      }
    }
  }
}

/** 规则的文字表述，如“每天 08:30”“每年 3、6 月每天 08:00”“3、6 月 1 日的周一 08:00”。 */
export function recurrenceRuleLabel(rule: RecurrenceRule): string {
  const { second } = rule;
  const years = ascending(rule.years ?? []), months = ascending(rule.months ?? []), days = ascending(rule.days ?? []);
  const names = rule.weekdays?.length ? ascending(rule.weekdays).map((day) => weekdayLabels[day - 1]).join("、") : "";
  const monthly = !!days.length && !months.length && !years.length;
  const day = days.length ? `${monthly ? calendarRepeatLabels.monthly + " " : ""}${join(days)} 日${names ? `的${names}` : ""}`
    : names ? `每${names}` : calendarRepeatLabels.daily;
  const hours = ascending(rule.hours ?? []), minutes = ascending(rule.minutes ?? []);
  const seconds = second ? `:${pad(second)}` : "";
  let clock: string;
  if (hours.length && minutes.length) {
    const times = hours.flatMap((hour) => minutes.map((minute) => `${pad(hour)}:${pad(minute)}${seconds}`));
    clock = times.length <= 4 ? times.join("、") : `${join(hours)} 时 ${join(minutes)} 分${second ? ` ${second} 秒` : ""}`;
  } else if (minutes.length) clock = `每小时第 ${join(minutes)} 分${second ? ` ${second} 秒` : ""}`;
  else if (hours.length) clock = `${join(hours)} 时每分钟${second ? `的第 ${second} 秒` : ""}`;
  else clock = "每分钟";
  // “每小时”“每分钟”已说明每天都触发，不再重复“每天”。
  const scope = [
    years.length ? `${join(years)} 年` : "",
    months.length ? `${years.length ? "" : calendarRepeatLabels.yearly + " "}${join(months)} 月` : "",
    day === calendarRepeatLabels.daily && (!hours.length || !minutes.length) ? "" : day,
  ].filter(Boolean);
  return [...scope, clock].join(" ");
}

export function recurrenceRulesLabel(rules: RecurrenceRule[]): string {
  return rules.map(recurrenceRuleLabel).join("；");
}
