import { useEffect, useRef } from "react";
import { Button, Select } from "antd";
import { weekdayLabels } from "../core/time/calendar";
import {
  newRecurrenceRule, nextRecurrence, recurrenceLimits, recurrenceUnits,
  type RecurrenceRule, type RecurrenceUnit,
} from "../core/time/recurrence";
import { Temporal } from "../core/time/temporal";
import { ActionButton } from "./ActionButton";
import "../styles/recurrence.css";

const wildcard = "*";
const everyLabel: Record<RecurrenceUnit, string> = {
  years: "每年", months: "每月", days: "每日", weekdays: "星期不限", hours: "每时", minutes: "每分",
};
const fieldName = { years: "年份", months: "月份", days: "日期", weekdays: "星期", hours: "小时", minutes: "分钟", second: "秒" } as const;
const pad = (value: number) => String(value).padStart(2, "0");

function valueLabel(field: RecurrenceUnit | "second", value: number): string {
  switch (field) {
    case "years": return `${value} 年`;
    case "months": return `${value} 月`;
    case "days": return `${value} 日`;
    case "weekdays": return weekdayLabels[value - 1];
    case "hours": return `${pad(value)} 时`;
    case "minutes": return `${pad(value)} 分`;
    default: return `${pad(value)} 秒`;
  }
}

/** 下拉的备选取值：年份列给 year 起十年并补入已选年份，其余列给出完整范围。 */
function fieldOptions(field: RecurrenceUnit, selected: number[] | undefined, year: number): number[] {
  const { min, max } = recurrenceLimits[field];
  if (field !== "years") return Array.from({ length: max - min + 1 }, (_, index) => min + index);
  const first = Math.max(min, Math.min(year, max));
  const upcoming = Array.from({ length: Math.min(first + 9, max) - first + 1 }, (_, index) => first + index);
  return [...new Set([...upcoming, ...(selected ?? [])])].sort((a, b) => a - b);
}

function UnitSelect({ id, name, unit, values, year, disabled, onChange }: {
  id: string; name: string; unit: RecurrenceUnit; values: number[] | undefined; year: number; disabled: boolean;
  onChange: (values: number[] | undefined) => void;
}) {
  const text = values === undefined ? everyLabel[unit] : values.map((value) => valueLabel(unit, value)).join("、");
  const options = [{ value: wildcard, label: everyLabel[unit] },
    ...fieldOptions(unit, values, year).map((value) => ({ value, label: valueLabel(unit, value) }))];
  return <Select id={id} className="recurrence-unit" aria-label={name} mode="multiple" showSearch={false}
    allowClear={false} disabled={disabled} maxTagCount={0} maxTagPlaceholder={() => text} virtual={false}
    placeholder={`选择${name}`} value={values === undefined ? [wildcard] : values} options={options}
    onChange={(next: (number | string)[]) => {
      const picked = next.filter((item): item is number => typeof item === "number").sort((a, b) => a - b);
      // 勾选“每”即取每一，取消“每”保持不变；取消最后一个取值记为尚未选择。
      if (next.includes(wildcard)) onChange(values === undefined ? picked : undefined);
      else if (next.length || values !== undefined) onChange(picked);
    }} />;
}

/** 一条规则的七个单位；多条规则时以 name（如“规则 2”）区分各下拉的名称。 */
export function RecurrenceRuleEditor({ id, name, value, year, disabled, onChange }: {
  id: string; name?: string; value: RecurrenceRule; year?: number; disabled?: boolean; onChange: (rule: RecurrenceRule) => void;
}) {
  const label = (field: RecurrenceUnit | "second") => `${name ? `${name} 的` : ""}${fieldName[field]}`;
  const anchor = year ?? Temporal.Now.plainDateISO().year;
  return <div className="recurrence-units">
    {recurrenceUnits.map((unit) => <UnitSelect key={unit} id={`${id}-${unit}`} name={label(unit)} unit={unit} values={value[unit]}
      year={anchor} disabled={!!disabled} onChange={(values) => onChange({ ...value, [unit]: values })} />)}
    <Select<number> id={`${id}-second`} className="recurrence-unit" aria-label={label("second")} virtual={false} disabled={disabled}
      value={value.second ?? 0} options={fieldOptions("minutes", undefined, anchor).map((second) => ({ value: second, label: valueLabel("second", second) }))}
      onChange={(second) => onChange({ ...value, second: second || undefined })} />
  </div>;
}

function NextTrigger({ rule, after }: { rule: RecurrenceRule; after: Temporal.PlainDateTime }) {
  const next = nextRecurrence(rule, after);
  if (!next) return null;
  const date = `${next.year !== after.year ? `${next.year} 年 ` : ""}${next.month} 月 ${next.day} 日`;
  const time = `${pad(next.hour)}:${pad(next.minute)}${next.second ? `:${pad(next.second)}` : ""}`;
  return <span className="subtle">下次执行 {date} {time}</span>;
}

/** 多条周期规则。多于一条时显示序号和删除；给出 after（目标时区的当地时刻）时显示每条规则的下一次触发。 */
export function RecurrenceRulesEditor({ id, value, disabled, after, onChange }: {
  id: string; value: RecurrenceRule[]; disabled?: boolean; after?: Temporal.PlainDateTime;
  onChange: (rules: RecurrenceRule[]) => void;
}) {
  const nextFocus = useRef<number | undefined>(undefined);
  const several = value.length > 1;
  useEffect(() => {
    if (nextFocus.current === undefined) return;
    document.getElementById(`${id}-rule-${nextFocus.current}-hours`)?.focus();
    nextFocus.current = undefined;
  }, [id, value.length]);
  return <div className="recurrence-rules">
    {value.map((rule, index) => <div key={index} className="recurrence-item">
      {(several || after) && <div className="recurrence-item-head">
        {several && <span>规则 {index + 1}</span>}
        {after && <NextTrigger rule={rule} after={after} />}
        {several && <ActionButton type="text" danger disabled={disabled} className="recurrence-item-remove"
          aria-label={`删除规则 ${index + 1}`}
          onClick={() => {
            nextFocus.current = Math.min(index, value.length - 2);
            onChange(value.filter((_, position) => position !== index));
          }}>删除</ActionButton>}
      </div>}
      <RecurrenceRuleEditor id={`${id}-rule-${index}`} name={several ? `规则 ${index + 1}` : undefined} value={rule} year={after?.year}
        disabled={disabled}
        onChange={(next) => onChange(value.map((item, position) => position === index ? next : item))} />
    </div>)}
    <Button type="dashed" htmlType="button" disabled={disabled || value.length >= recurrenceLimits.rules}
      onClick={() => {
        nextFocus.current = value.length;
        onChange([...value, newRecurrenceRule()]);
      }}>添加规则</Button>
  </div>;
}
