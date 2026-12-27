import type { ComponentPropsWithRef } from "react";
import "../styles/control-groups.css";

// Preserve static APIs, generics, locale and refs. The host's PlatformTheme owns tokens
// and component defaults. Product actions and linear progress use the shared behavior.
export {
  Alert, App, AutoComplete, Breadcrumb, Calendar, Carousel, Checkbox, Collapse, ColorPicker,
  ConfigProvider, DatePicker, Descriptions, Drawer, Dropdown, Empty, Flex, Form, Input, InputNumber,
  Layout, Listy, Masonry, Modal, Pagination, Popconfirm, Popover, Radio, Segmented, Select, Skeleton,
  Slider, Space, Spin, Steps, Switch, Tabs, Timeline, Tooltip, Typography, Upload, theme,
} from "antd";
export type {
  InputRef, MenuProps, ModalFuncProps, TableColumnType, TableColumnsType, TableProps, ThemeConfig, UploadFile,
} from "antd";
export { ActionButton as Button } from "./ActionButton";
export { ProgressBar as Progress } from "./ProgressBar";

/** A semantic hit target for a row, drag handle, calendar cell or chart key.
 * Keep button keyboard semantics and forward pointer capture and drag attributes unchanged. */
export function PressTarget({ type = "button", ...props }: ComponentPropsWithRef<"button">) {
  return <button type={type} {...props} data-press-target="" />;
}

/** Native file pickers and calendar dates preserve their browser event and value contracts. */
export function NativeField(props: ComponentPropsWithRef<"input"> & { type: "date" | "file" }) {
  return <input {...props} data-native-field="" />;
}
export { SkinPicker } from "./SkinPicker";
export { ThemeRail } from "../theme/presentation";
export { GlassSettings } from "../theme/settings";
