export const STATUS_INLINE_CONTROLS = "status-inline-controls";
export const STATUS_INLINE_BACKGROUND = "status-inline-background";
// 驾驶舱画面侧边快捷区：宿主提供该特征后接受带 area 的内联按钮，驱动据此决定是否声明。
export const STATUS_SIDE_CONTROLS = "status-side-controls";
// 侧边快捷区的位置：side-start 在画面起始侧垂直中部，side-end 在画面结束侧垂直中部。
export const PAGE_HEADER_AREAS = ["side-start", "side-end"] as const;
export type PageHeaderArea = (typeof PAGE_HEADER_AREAS)[number];
// 侧边按钮的图标名由宿主限界映射，驱动按名称声明；收缩为图标按钮时据此辨认。
export const PAGE_HEADER_ICONS = ["hand", "release", "verify", "stand", "lie", "stop", "estop", "microphone", "speech", "phrases", "pin"] as const;
export type PageHeaderIcon = (typeof PAGE_HEADER_ICONS)[number];
type PageHeaderSlider = { min: number; max: number; step: number; unit?: string };
// slot 为 card 的条目进入卡片头插槽；为 inline 的条目按声明顺序排入状态胶囊的操作区。
// 按钮的 tone 只接受 danger。选项的 expand 表示该选项在控制帧生效时展开胶囊详情。
// area 只用于内联按钮：排入驾驶舱画面相应一侧的快捷区，必须带 icon。busy 表示操作执行中，
// 宿主显示加载状态并拒绝重复点击。reveal 表示点击后展开本控制帧在画面内的浮层，动作照常回传。
export type PageHeaderItem = { id: string; kind: "select" | "tabs" | "button" | "text"; label: string;
  value?: string; options?: { label: string; value: string; expand?: true }[]; disabled?: boolean; safety?: boolean;
  slider?: PageHeaderSlider; slot?: "card" | "inline"; tone?: "success" | "warning" | "danger" | "info" | "neutral";
  area?: PageHeaderArea; icon?: PageHeaderIcon; busy?: boolean; reveal?: true };
export type FrameHeader = { items: readonly PageHeaderItem[]; onAction: (id: string, value?: string) => void };
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown, maximum: number) => typeof value === "string" && value.length > 0 && value.length <= maximum &&
  !/[\u0000-\u001f\u007f]|<[^>]*>|(?:https?:\/\/|javascript:|data:)/i.test(value);

export function parsePageHeaderItems(value: unknown): PageHeaderItem[] | null {
  if (!Array.isArray(value) || value.length > 8) return null;
  try { if (new TextEncoder().encode(JSON.stringify(value)).length > 16 * 1024) return null; } catch { return null; }
  const ids = new Set<string>();
  for (const item of value) {
    if (!record(item) || Object.keys(item).some((key) => !["id", "kind", "label", "value", "options", "disabled", "safety", "slot", "tone"].includes(key)) ||
      typeof item.id !== "string" || !/^[a-z][a-z0-9._-]{0,63}$/.test(item.id) || ids.has(item.id) ||
      !["select", "tabs", "button", "text"].includes(String(item.kind)) || !text(item.label, 80) ||
      (item.slot !== undefined && item.slot !== "card" && item.slot !== "inline") ||
      (item.tone !== undefined && (item.kind === "text" ? !["success", "warning", "danger", "info", "neutral"].includes(String(item.tone))
        : item.kind !== "button" || item.tone !== "danger")) ||
      item.disabled !== undefined && typeof item.disabled !== "boolean" || item.value !== undefined && !text(item.value, 128) ||
      item.safety !== undefined && (item.kind !== "button" || typeof item.safety !== "boolean")) return null;
    ids.add(item.id);
    if (item.kind === "select" || item.kind === "tabs") {
      if (!Array.isArray(item.options) || !item.options.length || item.options.length > 16) return null;
      const values = new Set<string>();
      for (const option of item.options) {
        if (!record(option) || Object.keys(option).some((key) => key !== "label" && key !== "value" && key !== "expand") ||
          option.expand !== undefined && option.expand !== true ||
          !text(option.label, 80) || !text(option.value, 128) || values.has(option.value as string)) return null;
        values.add(option.value as string);
      }
      if (item.value !== undefined && !values.has(item.value as string)) return null;
    } else if (item.options !== undefined) return null;
  }
  return value as PageHeaderItem[];
}

export function isCockpitSideItem(item: Pick<PageHeaderItem, "slot" | "area">) {
  return item.slot === "inline" && item.area !== undefined;
}

export function validPageHeaderSliderValue(slider: PageHeaderSlider, value?: string): boolean {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d{0,2})$/.test(value)) return false;
  const number = Number(value);
  return number >= slider.min && number <= slider.max && (number - slider.min) % slider.step === 0;
}

// 滑条条目的名称可以带一段说明，写成“名称 · 说明”。说明由驱动给出当前实际生效的取值（例如
// 速度滑条对应的轴值），宿主把它显示在滑条旁，并写进提示和无障碍文字；没有说明的旧驱动保持原样。
// 这种写法只用于兼容已发布的驱动桥接输入，新的协议字段和界面不再沿用。
export function pageHeaderSliderLabel(label: string): { name: string; detail: string } {
  const index = label.indexOf(" · "); // ui-lint-allow-middle-dot: 兼容已发布驱动桥接的滑条名称输入格式
  if (index <= 0) return { name: label, detail: "" };
  return { name: label.slice(0, index), detail: label.slice(index + 3).trim() };
}

export function parseStatusInlineHeaderItems(value: unknown): PageHeaderItem[] | null {
  if (!Array.isArray(value) || value.length > 8) return null;
  try { if (new TextEncoder().encode(JSON.stringify(value)).length > 16 * 1024) return null; } catch { return null; }
  const normalized = [];
  for (const item of value) {
    if (!record(item)) return null;
    if (item.id === "manual-lease" && (item.kind !== "button" || !["claim", "claim-stand", "release", "verify-stop"].includes(String(item.value)) ||
        (item.value === "claim" || item.value === "claim-stand") && item.safety === true ||
        item.value === "claim-stand" && item.area === undefined)) return null;
    // 只有已协商的侧边按钮可以携带图标、加载标记和浮层声明。普通页、卡片仍使用原有字段白名单。
    if (item.area !== undefined) {
      const { area, icon, busy, reveal, ...button } = item;
      if (button.kind !== "button" || button.slot !== "inline" ||
          !PAGE_HEADER_AREAS.some((name) => name === area) || !PAGE_HEADER_ICONS.some((name) => name === icon) ||
          busy !== undefined && typeof busy !== "boolean" || reveal !== undefined && reveal !== true) return null;
      normalized.push(button);
      continue;
    }
    if (item.slider === undefined) { normalized.push(item); continue; }
    const { slider, ...fields } = item;
    if (item.kind !== "select" || item.options !== undefined || item.slot !== undefined && item.slot !== "inline" ||
        !record(slider) || Object.keys(slider).some((key) => !["min", "max", "step", "unit"].includes(key)) ||
        typeof slider.min !== "number" || typeof slider.max !== "number" || typeof slider.step !== "number" ||
        slider.unit !== undefined && !text(slider.unit, 8) ||
        ![slider.min, slider.max, slider.step].every(Number.isInteger) || slider.min < 0 || slider.max > 100 || slider.max <= slider.min ||
        slider.step <= 0 || (slider.max - slider.min) % slider.step !== 0 || typeof item.value !== "string" ||
        !validPageHeaderSliderValue({ min: slider.min, max: slider.max, step: slider.step }, item.value)) return null;
    normalized.push({ ...fields, options: [{ label: item.value, value: item.value }] });
  }
  return parsePageHeaderItems(normalized) ? value as PageHeaderItem[] : null;
}
