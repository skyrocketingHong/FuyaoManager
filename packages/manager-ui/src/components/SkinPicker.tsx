import { ColorPicker, Segmented, Select } from "antd";
import { useId } from "react";
import { ActionButton } from "./ActionButton";
import { DEFAULT_PLATFORM_ACCENT, techAccents, platformSkins, platformThemeVariables, type PlatformSkin } from "../theme/appearance";

export function SkinPicker({ value = "standard", onChange, accent, onAccentChange, colorLabels, label = "深色皮肤", labels = { standard: "标准深色", "navy-tech": "科技深蓝" }, disabled }: {
  accent?: string;
  onAccentChange?: (color: string) => void;
  colorLabels?: Record<keyof typeof techAccents | "custom" | "label", string>;
  value?: PlatformSkin; onChange: (skin: PlatformSkin, recommendedAccent: string) => void; label?: string;
  labels?: Record<PlatformSkin, string>; disabled?: boolean;
}) {
  const name = useId();
  const colors = colorLabels ?? { label: "科技配色", blue: "冰蓝", teal: "青绿", violet: "星紫", gold: "琥珀金", silver: "银灰", custom: "自定义配色" };
  const color = accent ?? techAccents.blue;
  const entries = Object.entries(techAccents);
  const swatch = (hex: string, text: string) => <span className="skin-swatch">
    <span aria-hidden="true" style={{ backgroundColor: hex }} />{text}
  </span>;
  return <div className="skin-picker"><Segmented<PlatformSkin> name={name} aria-label={label} disabled={disabled} value={value}
    onChange={skin => onChange(skin, skin === "navy-tech" ? techAccents.blue : DEFAULT_PLATFORM_ACCENT)}
    options={platformSkins.map(skin => {
      const v = platformThemeVariables("dark", skin === "navy-tech" ? color : undefined, skin);
      return { value: skin, label: <span className="skin-option">
        <svg viewBox="0 0 110 54" width="110" height="54" aria-hidden="true" focusable="false">
          <rect width="110" height="54" rx="6" fill={v["--background"]} />
          <rect x="3" y="3" width="24" height="48" rx="4" fill={v["--sidebar-bg"]} />
          <path d="M8 11h14M8 27h11M8 35h13M8 43h9" stroke={v["--muted-foreground"]} strokeWidth="2" />
          <rect x="6" y="16" width="18" height="6" rx="2" fill={v["--accent"]} />
          <path d="M7 16v6" stroke={v["--primary"]} strokeWidth="2" />
          <rect x="31" y="17" width="74" height="32" rx="4" fill={v["--card"]} stroke={v["--border"]} />
          <path d="M32 9h26" stroke={v["--foreground"]} strokeWidth="3" />
          <rect x="85" y="6" width="20" height="7" rx="3" fill={v["--primary-fill"]} />
          <path d="M37 41l11-9 13 4 14-11 11 6 13-8" stroke={v["--primary"]} strokeWidth="2" fill="none" />
        </svg>{labels[skin]}
      </span> };
    })} />
    {value === "navy-tech" && onAccentChange && <div className="skin-colors">
      <Select<string> aria-label={colors.label} value={color} disabled={disabled}
        onChange={onAccentChange} virtual={false} options={entries.map(([id, hex]) => ({
          value: hex, label: swatch(hex, colors[id as keyof typeof techAccents]),
        }))}
        labelRender={() => {
          const id = entries.find(([, hex]) => hex === color)?.[0] as keyof typeof techAccents | undefined;
          return swatch(color, id ? colors[id] : color.toUpperCase());
        }} />
      <ColorPicker value={color} disabled={disabled} format="hex" disabledAlpha
        onChangeComplete={next => onAccentChange(next.toHexString().toLowerCase())}>
        <ActionButton disabled={disabled}>{colors.custom}</ActionButton>
      </ColorPicker>
    </div>}
  </div>;
}
