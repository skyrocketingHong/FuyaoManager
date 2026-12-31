import { Table, Tooltip, type TableColumnsType, type TableProps, type TableRef } from "antd";
import { cloneElement, Fragment, isValidElement, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type Ref } from "react";
import { LoadingState } from "./LoadingState";
import { fitIdentifier } from "./textFit";
import { sortableColumns } from "./tableSort";
import "../styles/table-text.css";
import "../styles/table.css";

const onResize = new Map<Element, () => void>();
let observer: ResizeObserver | undefined;
const fontsChanged = () => onResize.forEach(measure => measure());
let warmUntil = 0;

type TextKind = "text" | "identifier" | "code" | "wrap" | "title";

/** 先换行或给标识留末段。展示副本不参与复制、查找和辅助技术朗读。 */
export function TableText(props: TextProps) {
  if (props.kind === "wrap" || typeof props.children === "number") return <span
    className={props.className ? "table-text " + props.className : "table-text"} data-overflow-skip="" data-text-kind="wrap">{props.children}</span>;
  return <SingleLine {...props} />;
}

type TextProps = {
  children: string | number; className?: string; kind?: TextKind; full?: string;
};

function SingleLine({ children, className, kind = "text", full }: TextProps) {
  const label = useRef<HTMLSpanElement>(null);
  const popup = useRef<HTMLSpanElement>(null);
  const value = String(children);
  const original = full ?? value;
  const [short, setShort] = useState<string>();
  const [open, setOpen] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const clipped = !!short || original !== value;
  const pressed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cancel = () => clearTimeout(timer.current);
  const show = () => { cancel(); warmUntil = Infinity; setOpen(true); };
  const hide = () => { cancel(); if (warmUntil === Infinity) warmUntil = performance.now() + 400; setOpen(false); };
  const inside = (target: EventTarget | null) => target instanceof Node &&
    (label.current?.contains(target) || popup.current?.closest(".ant-tooltip")?.contains(target));
  const blur = (event: { relatedTarget: EventTarget | null }) => {
    if (!inside(event.relatedTarget)) hide();
  };
  useLayoutEffect(() => {
    const node = label.current;
    if (!node) return;
    const parent = node.closest<HTMLElement>("button,a[href],[role=button],[role=option],.ant-select-item-option");
    setInteractive(!!parent);
    const measure = () => {
      if (!node.clientWidth) return;
      const tooLong = node.hasAttribute("data-fit-wrap") || node.scrollWidth > node.clientWidth ||
        (kind === "title" && node.scrollHeight > node.clientHeight + 1);
      const middle = kind === "identifier" || kind === "code";
      const fitted = middle && tooLong ? fitIdentifier(value, node.clientWidth, getComputedStyle(node), kind === "code") : value;
      setShort(!tooLong || (middle && fitted === value) ? undefined : fitted);
    };
    observer ??= new ResizeObserver(entries => {
      for (const entry of entries) onResize.get(entry.target)?.();
    });
    if (!onResize.size) document.fonts?.addEventListener("loadingdone", fontsChanged);
    onResize.set(node, measure);
    observer.observe(node);
    if (clipped) {
      parent?.addEventListener("focus", show);
      parent?.addEventListener("blur", blur);
    }
    return () => {
      cancel();
      parent?.removeEventListener("focus", show);
      parent?.removeEventListener("blur", blur);
      observer?.unobserve(node);
      onResize.delete(node);
      if (!onResize.size) document.fonts?.removeEventListener("loadingdone", fontsChanged);
    };
  }, [value, kind, clipped]);

  useLayoutEffect(() => {
    if (!open || !clipped) { setOpen(false); return; }
    const dismiss = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.type === "pointerdown" && inside(event.target)) return;
      hide();
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", dismiss, true);
    return () => {
      warmUntil = performance.now() + 400;
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", dismiss, true);
    };
  }, [open, clipped]);

  const replacement = short && short !== value ? short : undefined;
  const text = (
    <span ref={label} className={className ? "table-text " + className : "table-text"}
      data-overflow-skip="" data-text-kind={kind} tabIndex={clipped && !interactive ? 0 : undefined}
      data-short={replacement}
      onCopy={full ? event => {
        event.clipboardData.setData("text/plain", original);
        event.preventDefault();
      } : undefined}
      data-fit-wrap={short === "" || undefined} aria-label={full && original !== value ? original : undefined}
      onFocus={clipped ? show : undefined} onBlur={blur}
      onPointerEnter={event => {
        if (!clipped || event.pointerType === "touch") return;
        cancel();
        timer.current = setTimeout(show, performance.now() < warmUntil ? 0 : 320);
      }}
      onPointerLeave={event => {
        if (event.pointerType !== "touch" && !event.currentTarget.matches(":focus-visible")) hide();
      }}
      onPointerDown={event => {
        pressed.current = false;
        if (!clipped || event.pointerType !== "touch") return;
        cancel();
        timer.current = setTimeout(() => { pressed.current = true; show(); }, 450);
      }}
      onPointerCancel={cancel} onPointerUp={cancel}
      onClickCapture={event => {
        if (pressed.current && event.detail) {
          event.preventDefault();
          event.stopPropagation();
        }
        pressed.current = false;
      }}
      onClick={clipped && !interactive ? show : undefined}>
      {value}
    </span>
  );
  if (!clipped) return text;
  const style = open && label.current ? getComputedStyle(label.current) : undefined;
  return <Tooltip placement={style?.direction === "rtl" ? "topRight" : "topLeft"} open={open} trigger={[]}
    fresh autoAdjustOverflow motion={{ motionName: "" }}
    styles={{ root: { maxWidth: "min(34rem, calc(100dvw - 16px))" } }}
    title={<span ref={popup} tabIndex={-1} onBlur={blur} className="table-text-full" style={{ font: style?.font, direction: style?.direction as "rtl" | "ltr" }}>{original}</span>}>{text}</Tooltip>;
}

// 只取渲染后的文字。带交互、图标或多行结构的单元格由各列指定可省略的部分。
export function tableCellText(value: ReactNode, wrap = true) {
  if (!wrap) {
    if (typeof value === "string" && value && value !== "—") return <TableText>{value}</TableText>;
    if (isValidElement<{ children?: ReactNode; onClick?: unknown; tabIndex?: number }>(value) &&
        !value.props.onClick && value.props.tabIndex === undefined &&
        (value.type === Fragment || value.type === "strong" || value.type === "code" ||
          value.type === "span" || value.type === "time") && typeof value.props.children === "string") {
      return cloneElement(value, undefined, <TableText>{value.props.children}</TableText>);
    }
    return value;
  }
  if (typeof value === "string" && value && value !== "—") return <TableText kind="wrap">{value}</TableText>;
  if (isValidElement<{ children?: ReactNode; onClick?: unknown; tabIndex?: number }>(value) &&
      !value.props.onClick && value.props.tabIndex === undefined &&
      (value.type === Fragment || value.type === "strong" || value.type === "code" ||
        value.type === "span" || value.type === "time") && typeof value.props.children === "string") {
    return cloneElement(value, undefined, <TableText kind="wrap">{value.props.children}</TableText>);
  }
  return value;
}

export function textColumns<Row extends object>(
  columns: TableColumnsType<Row>,
  options?: { wrap?: boolean },
): TableColumnsType<Row> {
  const wrap = options?.wrap ?? true;
  return columns.map(column => {
    if ("children" in column && column.children) return { ...column, children: textColumns(column.children, options) };
    const { render, ellipsis } = column;
    if (ellipsis === false) return column;
    return {
      ...column,
      ellipsis: wrap ? undefined : (!render || ellipsis ? { showTitle: false } : undefined),
      render: (value, row, index) => tableCellText(render ? render(value, row, index) : value, wrap),
    };
  });
}

/** Shared Ant table renderer. Driver pages can use it without loading row motion or the Temporal polyfill. */
export function TextTable<Row extends object>({ ref, textWrap, columns, manualSorting, className, ...props }: TableProps<Row> & {
  ref?: Ref<TableRef>;
  textWrap?: boolean;
  manualSorting?: boolean;
}) {
  const resolved = columns && !manualSorting ? sortableColumns(columns) : columns;
  // Pending data must never reach row keys, renderers, sorters or selection callbacks.
  const empty = props.locale?.emptyText;
  const placeholder = isValidElement<ComponentProps<typeof LoadingState>>(empty) && empty.type === LoadingState;
  const pending = !props.dataSource?.length && (props.loading === true || placeholder);
  const locale = pending ? { ...props.locale, emptyText: <LoadingState variant="section"
    columns={columns?.filter(column => !column.hidden).length} skeleton="table" {...(placeholder ? empty.props : {})} /> } : props.locale;
  return <Table<Row> ref={ref} size="small" {...props} locale={locale} loading={pending ? false : props.loading} tableLayout={props.tableLayout ?? "fixed"}
    sortDirections={props.sortDirections ?? ["ascend", "descend"]}
    columns={resolved && textColumns(resolved, { wrap: textWrap })}
    className={["data-table", className].filter(Boolean).join(" ")} />;
}
