import { createContext, useContext, type ReactNode } from "react";

export interface CalendarI18n {
  locale: string;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

export const defaultCalendarZh: Record<string, string> = {
  "calendar.interval": "日期和时间区间",
  "calendar.dateType": "日期类型",
  "calendar.anchor.gregorian": "公历日期",
  "calendar.anchor.lunar": "农历日期",
  "calendar.anchor.qingming": "清明节气",
  "calendar.anchor.eve": "农历除夕",
  "calendar.startDate": "起始日期",
  "calendar.startYear": "起始年",
  "calendar.lunarYear": "农历年",
  "calendar.lunarMonth": "农历月",
  "calendar.lunarDay": "农历日",
  "calendar.monthNumber": "第 {month} 月",
  "calendar.dayNumber": "第 {day} 日",
  "calendar.leapMonth": "闰{month}",
  "calendar.days": "持续天数（含首日）",
  "calendar.startTime": "首日开始时间（默认零点）",
  "calendar.endTime": "末日结束时间（默认全天）",
  "calendar.month": "月份",
  "calendar.monthFilter": "限定月份",
  "calendar.allMonths": "全部月份",
  "calendar.dayOfMonth": "日号",
  "calendar.weekday": "星期",
  "calendar.repeat.monthly": "每月",
  "calendar.since": "生效起算日（公历）",
  "calendar.lunarAnniversary": "农历{month}{day}",
  "calendar.lunarDayOnly": "农历{day}",
  "calendar.lunarMonthOnly": "农历{month}",
  "calendar.wholeMonth": "整月",
  "calendar.monthDayNumber": "{day} 日",
  "calendar.frequency": "重复频率",
  "calendar.repeat.once": "不重复",
  "calendar.repeat.daily": "每天",
  "calendar.repeat.weekly": "每周",
  "calendar.repeat.yearly": "每年",
  "calendar.count": "总次数（含首次）",
  "calendar.unlimited": "不限次数",
  "calendar.yearEvent": "{year} 年{event}",
  "calendar.lunarDate": "农历 {year} 年{month}{day}",
  "calendar.allDay": "全天",
  "calendar.times": "{start} 至 {end}",
  "calendar.timesAcrossDays": "首日 {start} 至末日 {end}",
  "calendar.daySpan": "{days} 天",
  "calendar.totalCount": "共 {count} 次",
  "calendar.invalidInterval": "请检查起始日期、持续天数和重复次数是否在有效范围内。",
  "calendar.invalidHours": "单日区间的结束时间须晚于开始时间。"
};

function interpolate(template: string, vars?: Record<string, string | number>) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}

export const defaultCalendarI18n: CalendarI18n = {
  locale: "zh-CN",
  t: (key, vars) => interpolate(defaultCalendarZh[key] ?? key, vars),
};

const CalendarI18nContext = createContext<CalendarI18n>(defaultCalendarI18n);
let calendarFallback: (() => CalendarI18n) | undefined;

export function setCalendarI18nFallback(factory: (() => CalendarI18n) | undefined) {
  calendarFallback = factory;
}

export function resolveCalendarI18n(i18n?: CalendarI18n): CalendarI18n {
  return i18n ?? calendarFallback?.() ?? defaultCalendarI18n;
}

export function CalendarI18nProvider({ value, children }: { value: CalendarI18n; children: ReactNode }) {
  return <CalendarI18nContext.Provider value={value}>{children}</CalendarI18nContext.Provider>;
}

export function useCalendarI18n(): CalendarI18n {
  const ctx = useContext(CalendarI18nContext);
  return ctx === defaultCalendarI18n ? resolveCalendarI18n() : ctx;
}
