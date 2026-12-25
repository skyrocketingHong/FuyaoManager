import { Input, Select } from "antd";
import { LunarMonth, LunarYear } from "tyme4ts";
import {
  calendarRepeatLabels, calendarStartDate, calendarYearLimits, toLunarDateText, weekdayLabels, type CalendarInterval,
} from "fuyao-decorations/calendar";
import { Temporal } from "../core/time/temporal";
import "../styles/calendar-interval.css";

const monthNames = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"];
const dayNames = ["初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十",
  "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十", "廿一", "廿二", "廿三",
  "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十"];
const repeatOptions = [...Object.entries(calendarRepeatLabels).map(([value, label]) => ({ value, label })),
  { value: "whole-month", label: "指定月份（整月）" }];
const anchorOptions = [
  { value: "gregorian", label: "公历日期" }, { value: "lunar", label: "农历日期" },
  { value: "qingming", label: "清明节气" }, { value: "eve", label: "农历除夕" },
] as const;
type Anchor = (typeof anchorOptions)[number]["value"];
const pad = (n: number) => String(n).padStart(2, "0");
const validYear = (s: string) => /^\d{4}$/.test(s) && +s >= calendarYearLimits.min && +s <= calendarYearLimits.max;

function DateParts({ id, value, onChange }: {
  id: string; value: CalendarInterval; onChange: (start: string) => void;
}) {
  const { calendar, repeat, start = "" } = value;
  const lunar = calendar === "lunar";
  const fixed = repeat === "once";
  const parts = start.split("-");
  const year = fixed ? parts.shift() ?? "" : "";
  const [rawMonth = "01", rawDay = "01"] = parts;
  const month = parseInt(rawMonth, 10) * (rawMonth.endsWith("L") ? -1 : 1);
  const day = Number(rawDay);
  const namedMonths = monthNames.flatMap((name, i) => {
    const current = i + 1;
    const option = { value: current, label: lunar ? name : `${current} 月` };
    if (!lunar || fixed && (!validYear(year) || LunarYear.fromYear(year).getLeapMonth() !== current)) return [option];
    return [option, { value: -current, label: `闰${name}` }];
  });
  const dayLimit = (y: string, m: number) => lunar
    ? fixed && validYear(y) ? LunarMonth.fromYm(y, m).getDayCount() : 30
    : Temporal.PlainDate.from({ year: 2000, month: m, day: 1 }).daysInMonth;
  const set = (y: string, m: number, d: number) => {
    if (lunar && fixed && validYear(y) && m < 0 && LunarYear.fromYear(y).getLeapMonth() !== -m) m = -m;
    onChange(`${fixed ? y + "-" : ""}${pad(Math.abs(m))}${m < 0 ? "L" : ""}-${pad(Math.min(d, dayLimit(y, m)))}`);
  };
  return <>
    {fixed && <label htmlFor={`${id}-year`}>农历年<Input type="number" id={`${id}-year`} min={calendarYearLimits.min}
      max={calendarYearLimits.max} required value={year} onChange={(event) => set(event.target.value, month, day)} /></label>}
    <label htmlFor={`${id}-month`}>{lunar ? "农历月" : "月份"}<Select id={`${id}-month`} value={month} options={namedMonths} virtual={false}
      onChange={(next) => set(year, next, day)} /></label>
    <label htmlFor={`${id}-day`}>{lunar ? "农历日" : "日期"}<Select id={`${id}-day`} value={day} virtual={false}
      options={Array.from({ length: dayLimit(year, month) }, (_, i) => ({ value: i + 1, label: lunar ? dayNames[i] : `${i + 1} 日` }))}
      onChange={(next) => set(year, month, next)} /></label>
  </>;
}

export function CalendarIntervalEditor({ id, value, onChange }: {
  id: string; value: CalendarInterval; onChange: (value: CalendarInterval) => void;
}) {
  const { repeat, calendar, start = "" } = value;
  const recurring = repeat !== "once";
  const anniversary = repeat === "yearly" || repeat === "once";
  const anchor: Anchor = /(^|-)qingming$/.test(start) ? "qingming" : /(^|-)eve$/.test(start) ? "eve" : calendar;
  const special = anchor === "qingming" || anchor === "eve";
  const wholeMonth = repeat === "daily" && !!value.month && value.days === 1 && !value.startTime && !value.endTime;
  const today = Temporal.Now.plainDateISO();
  const set = (fields: Partial<CalendarInterval>) => onChange({ ...value, ...fields });
  const sampleDate = () => {
    if (repeat === "once") return calendarStartDate(calendar, start) ?? today;
    if (repeat === "yearly") {
      for (let y = today.year; y <= Math.min(today.year + 200, 9999); y++) {
        const date = calendarStartDate(calendar, start, y);
        if (date) return date;
      }
    }
    return today;
  };
  const changePattern = (next: CalendarInterval["repeat"] | "whole-month", kind: Anchor = anchor) => {
    const date = sampleDate();
    const nextRepeat = next === "whole-month" ? "daily" : next;
    const nextCalendar = kind === "lunar" || kind === "eve" ? "lunar" : "gregorian";
    const min = calendarStartDate("lunar", "01-01", calendarYearLimits.min)!;
    const max = calendarStartDate("lunar", "eve", calendarYearLimits.max)!;
    const supported = Temporal.PlainDate.compare(date, min) < 0 ? min : Temporal.PlainDate.compare(date, max) > 0 ? max : date;
    const text = nextCalendar === "lunar" ? toLunarDateText(supported) : date.toString();
    const [year, month, day] = text.split("-");
    const pattern = kind === "qingming" || kind === "eve" ? kind : `${month}-${day}`;
    const patternYear = kind === "qingming" ? Math.min(calendarYearLimits.max, Math.max(calendarYearLimits.min, Number(year))) : year;
    const nextStart = nextRepeat === "once" ? `${patternYear}-${pattern}` : nextRepeat === "yearly" ? pattern
      : nextRepeat === "monthly" ? repeat === "monthly" ? pad(Math.min(Number(start), nextCalendar === "lunar" ? 30 : 31)) : day
      : nextRepeat === "weekly" ? repeat === "weekly" ? start : String(date.dayOfWeek) : undefined;
    const nextMonth = next === "whole-month" ? value.month ?? parseInt(month, 10)
      : nextRepeat === "once" || nextRepeat === "yearly" || wholeMonth && next === "daily" ? undefined : value.month;
    set({ repeat: nextRepeat, calendar: nextCalendar, start: nextStart, month: nextMonth,
      ...(next === "whole-month" ? { days: 1, startTime: undefined, endTime: undefined } : {}),
      ...(nextRepeat === "once" ? { count: undefined, since: undefined } : {}) });
  };
  return <fieldset className="calendar-interval-fields" id={id}>
    <legend>日期和时间区间</legend>
    <label htmlFor={`${id}-repeat`}>重复频率<Select<CalendarInterval["repeat"] | "whole-month"> id={`${id}-repeat`}
      value={wholeMonth ? "whole-month" : repeat} options={repeatOptions} virtual={false} onChange={next => changePattern(next)} /></label>
    <label htmlFor={`${id}-anchor`}>日期类型<Select<Anchor> id={`${id}-anchor`} value={anchor}
      options={anchorOptions.filter(item => anniversary || item.value === "gregorian" || item.value === "lunar")} virtual={false}
      onChange={next => changePattern(wholeMonth ? "whole-month" : repeat, next)} /></label>
    {repeat === "once" && anchor === "gregorian" && <label htmlFor={`${id}-date`}>起始日期<Input id={`${id}-date`} type="date" required
      value={start} min="0001-01-01" max="9999-12-31" onChange={(e) => set({ start: e.target.value })} /></label>}
    {!special && (repeat === "yearly" || repeat === "once" && calendar === "lunar") &&
      <DateParts id={id} value={value} onChange={start => set({ start })} />}
    {special && repeat === "once" && <label htmlFor={`${id}-year`}>{anchor === "eve" ? "农历年" : "起始年"}
      <Input type="number" id={`${id}-year`} min={calendarYearLimits.min} max={calendarYearLimits.max} required value={start.split("-")[0]}
        onChange={(event) => set({ start: `${event.target.value}-${anchor}` })} /></label>}
    {!anniversary && <label htmlFor={`${id}-filter-month`}>适用月份<Select id={`${id}-filter-month`} value={value.month ?? 0} virtual={false}
      options={[{ value: 0, label: "全部月份" }, ...monthNames.map((name, i) => ({ value: i + 1, label: calendar === "lunar" ? name : `${i + 1} 月` }))]}
      onChange={month => set({ month: month || undefined })} /></label>}
    {repeat === "monthly" && <label htmlFor={`${id}-day`}>每月日期<Select id={`${id}-day`} value={start} virtual={false}
      options={Array.from({ length: calendar === "lunar" ? 30 : 31 }, (_, i) => ({ value: pad(i + 1), label: calendar === "lunar" ? dayNames[i] : `${i + 1} 日` }))}
      onChange={start => set({ start })} /></label>}
    {repeat === "weekly" && <label htmlFor={`${id}-weekday`}>星期<Select id={`${id}-weekday`} value={start} virtual={false}
      options={weekdayLabels.map((label, i) => ({ label, value: String(i + 1) }))} onChange={start => set({ start })} /></label>}
    <label htmlFor={`${id}-days`}>持续天数（含起始日）<Input type="number" id={`${id}-days`} min={1} max={366} required
      value={value.days || ""} onChange={(event) => set({ days: Number(event.target.value) })} /></label>
    <label htmlFor={`${id}-start-time`}>首日开始时间<Input type="time" id={`${id}-start-time`}
      value={value.startTime ?? ""} onChange={(event) => set({ startTime: event.target.value || undefined })} /></label>
    <label htmlFor={`${id}-end-time`}>末日结束时间<Input type="time" id={`${id}-end-time`}
      value={value.endTime ?? ""} onChange={(event) => set({ endTime: event.target.value || undefined })} /></label>
    {recurring && <label htmlFor={`${id}-count`}>总次数（含首次）<Input type="number" id={`${id}-count`} min={1}
      max={9999} placeholder="不限次数" value={value.count ?? ""} onChange={event => {
        const count = event.target.value ? Number(event.target.value) : undefined;
        set({ count, since: value.since ?? (count ? today.toString() : undefined) });
      }} /></label>}
    {recurring && (value.count !== undefined || value.since) && <label htmlFor={`${id}-since`}>生效起算日（公历）
      <Input type="date" id={`${id}-since`} required={value.count !== undefined} value={value.since ?? ""}
        onChange={event => set({ since: event.target.value || undefined })} /></label>}
  </fieldset>;
}
