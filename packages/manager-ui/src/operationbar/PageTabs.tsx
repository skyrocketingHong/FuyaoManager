import { ConfigProvider, Segmented } from "antd";
import { useLayoutEffect, useRef } from "react";
import { animateSelection } from "../motion/selectionMotion";
import "./pageTabsMotion.css";

export type PageTabOption = { label: string; value: string; disabled?: boolean; reserve?: string };
const segmentedTheme = { token: { motion: false } };

// 操作栏页签标准组件：页内标签切换统一经 content 插槽接入操作栏，
// 以 segmented-group 呈现，不再使用 Tabs 撑高操作栏；后续新增标签页直接复用。
export function PageTabs({ value, options, onChange, disabled, ariaLabel = "页面页签" }: {
  value: string;
  options: PageTabOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const control = useRef<HTMLDivElement>(null);
  const selection = useRef<{ indicator: HTMLSpanElement; cancel: () => void; paint?: Animation; option?: HTMLElement }>(undefined);
  const previous = useRef<{ value: string; choices: string; box: { x: number; y: number; width: number; height: number } }>(undefined);
  useLayoutEffect(() => {
    const group = control.current?.querySelector(".ant-segmented-group");
    if (!group) return;
    const indicator = document.createElement("span");
    indicator.className = "topbar-tab-indicator";
    indicator.setAttribute("aria-hidden", "true");
    group.prepend(indicator);
    const cancel = () => {
      selection.current?.paint?.cancel();
      if (selection.current) selection.current.paint = undefined;
      group.removeAttribute("data-moving-selection");
    };
    selection.current = { indicator, cancel };
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    preference.addEventListener("change", cancel);
    // 外部尺寸变化直接采用原生选中位置。
    let groupBox = group.getBoundingClientRect();
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
      const next = group.getBoundingClientRect();
      if (next.width !== groupBox.width || next.height !== groupBox.height) {
        cancel();
        previous.current = undefined;
      }
      groupBox = next;
    }) : undefined;
    resize?.observe(group);
    window.addEventListener("resize", cancel);
    return () => {
      cancel();
      selection.current = undefined;
      resize?.disconnect();
      window.removeEventListener("resize", cancel);
      preference.removeEventListener("change", cancel);
      indicator.remove();
    };
  }, []);

  const selectedIndex = options.findIndex(option => option.value === value);
  useLayoutEffect(() => {
    const scroll = control.current?.closest<HTMLElement>(".topbar-main") ?? control.current;
    const selected = control.current?.querySelector("input:checked")?.closest("label");
    const reveal = () => {
      if (!scroll || !selected || scroll.clientWidth >= scroll.scrollWidth) return;
      const { left, right } = scroll.getBoundingClientRect();
      const option = selected.getBoundingClientRect();
      const padding = Number.parseFloat(getComputedStyle(scroll).scrollPaddingInlineStart) || 0;
      if (option.left < left + padding) scroll.scrollLeft += option.left - left - padding;
      else if (option.right > right - padding) scroll.scrollLeft += option.right - right + padding;
    };
    reveal();
    if (!scroll || !selected || typeof ResizeObserver === "undefined") return;
    let width = scroll.clientWidth;
    let itemWidth = selected.offsetWidth;
    const size = new ResizeObserver(() => {
      if (width === scroll.clientWidth && itemWidth === selected.offsetWidth) return;
      width = scroll.clientWidth;
      itemWidth = selected.offsetWidth;
      reveal();
    });
    size.observe(scroll);
    size.observe(selected);
    return () => size.disconnect();
  }, [value, selectedIndex]);

  useLayoutEffect(() => {
    const selected = control.current?.querySelector("input:checked")?.closest("label");
    const state = selection.current;
    const group = state?.indicator.parentElement;
    if (!state || !group || !selected) return;
    const to = selected.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const groupBox = group.getBoundingClientRect();
    const choices = JSON.stringify(options.map((option) => option.value));
    const last = previous.current;
    const painted = (state.paint ? state.indicator : state.option)?.getBoundingClientRect();
    const box = { x: to.left - groupBox.left, y: to.top - groupBox.top, width: to.width, height: to.height };
    state.option = selected;
    previous.current = { value, choices, box };
    if (!last || last.value === value || last.choices !== choices) return;
    // Activity 隐藏待更新的页签时会清理订阅，保留相对坐标供同一组选项重现时接续。
    const from = painted?.width ? painted : { ...last.box, x: groupBox.left + last.box.x, y: groupBox.top + last.box.y };
    state.cancel();
    if (!selected.classList.contains("ant-segmented-item-selected")) return;

    const style = getComputedStyle(selected);
    Object.assign(state.indicator.style, {
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${to.width}px`,
      height: `${to.height}px`,
      backgroundColor: style.backgroundColor,
      borderRadius: style.borderRadius,
      boxShadow: style.boxShadow,
    });
    const paint = animateSelection(state.indicator, from, to, "x", !!control.current?.matches(":focus-visible, :has(:focus-visible)"));
    if (paint) {
      state.paint = paint;
      group.setAttribute("data-moving-selection", "");
      paint.onfinish = () => { if (state.paint === paint) state.cancel(); };
    }
  });

  return (
    <ConfigProvider theme={segmentedTheme}>
      <Segmented
        ref={control}
        className="topbar-tabs"
        aria-label={ariaLabel}
        value={value}
        options={options.map(({ label, reserve, ...option }) => ({
          ...option,
          label: <span className="topbar-tab-label" data-page-tab-value={option.value}>
            <span>{label}</span><span aria-hidden="true">{reserve ?? label}</span>
          </span>,
        }))}
        disabled={disabled}
        onChange={(next) => onChange(String(next))}
      />
    </ConfigProvider>
  );
}
