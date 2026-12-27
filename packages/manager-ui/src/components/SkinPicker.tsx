import { ColorPicker, Segmented, Select } from "antd";
import { useId } from "react";
import { ActionButton } from "./ActionButton";
import { skinDefinition, type techAccents, platformSkins, platformThemeVariables, type PlatformSkin } from "../theme/appearance";

export function SkinPicker({ value = "standard", onChange, accent, onAccentChange, colorLabels, label = "皮肤选择", labels, available = platformSkins, disabled }: {
  accent?: string;
  onAccentChange?: (color: string) => void;
  colorLabels?: Partial<Record<keyof typeof techAccents | "rose" | "custom" | "label", string>>;
  value?: PlatformSkin; onChange: (skin: PlatformSkin, recommendedAccent: string) => void; label?: string;
  labels?: Partial<Record<PlatformSkin, string>>; available?: readonly PlatformSkin[]; disabled?: boolean;
}) {
  const name = useId();
  const active = skinDefinition(value);
  const colors = { rose: "玫瑰", ocean: "深海蓝", jade: "翡翠绿", cyan: "极光青", label: active.glass ? "玻璃配色" : "科技配色", blue: active.glass ? "晶蓝" : "冰蓝", teal: "青绿", violet: "星紫", gold: "琥珀金", silver: "银灰", custom: "自定义配色", ...colorLabels };
  const color = accent ?? active.defaultAccent;
  const entries = Object.entries(active.accents ?? {});
  const swatch = (hex: string, text: string) => <span className="skin-swatch">
    <span aria-hidden="true" style={{ backgroundColor: hex }} />{text}
  </span>;
  return <div className="skin-picker"><Segmented<PlatformSkin> name={name} aria-label={label} disabled={disabled} value={value}
    onChange={skin => onChange(skin, skinDefinition(skin).defaultAccent)}
    options={platformSkins.filter(id => available.includes(id)).map(skin => {
      const option = skinDefinition(skin);
      const v = platformThemeVariables(option.fixedMode ?? "light", option.id === value && option.accents ? color : undefined, skin);
      return { value: skin, label: <span className="skin-option" data-preview={skin}>
        <svg viewBox="0 0 110 54" width="110" height="54" aria-hidden="true" focusable="false">
          <rect width="110" height="54" rx="6" fill={v["--background"]} />
          <rect x="3" y="3" width="24" height="48" rx="4" fill={v["--sidebar-bg"]} />
          <path d="M8 11h14M8 27h11M8 35h13M8 43h9" stroke={v["--muted-foreground"]} strokeWidth="2" />
          <rect x="6" y="16" width="18" height="6" rx="2" fill={v["--accent"]} />
          <path d="M7 16v6" stroke={v["--primary"]} strokeWidth="2" />
          <rect x="31" y="17" width="74" height="32" rx="4" fill={v["--card"]} stroke={v["--border"]} />
          <path d="M32 9h26" stroke={v["--foreground"]} strokeWidth="3" />
          <rect x="85" y="6" width="20" height="7" rx="3" fill={v["--primary-fill"]} />
          {option.glass ? <g>
            <path d="M30 39Q56 4 107 25V48H30Z" fill={v["--primary"]} opacity=".45" />
            <circle cx="80" cy="29" r="15" fill="#7ad6d6" />
            <rect x="36" y="24" width="62" height="17" rx="8.5" stroke="white" fill="white" fillOpacity=".52" />
            <path d="M44 32h31" stroke={v["--primary"]} strokeWidth="3" strokeLinecap="round" />
          </g> : option.backdrop ? <g fill="none" stroke={v["--primary"]}>
            <path d="M32 3h18l4 2h26l4-2h21M31 24v-7h12m49 32h13v-8" />
            <path d="M36 29h64M36 39h64M50 20v25M72 20v25M94 20v25" opacity=".18" />
            <path className="skin-preview-trace" pathLength="1" d="M37 41l11-9 13 4 14-11 11 6 13-8" strokeWidth="2" />
            <circle cx="75" cy="25" r="3" fill={v["--primary"]} />
          </g> : <g fill={v["--muted-foreground"]}>
            <path d="M36 23h30v2H36zm0 8h39v2H36zm0 8h23v2H36z" />
            <path d="M85 22h14v4H85zm0 8h14v4H85zm0 8h14v4H85z" fill={v["--primary"]} />
          </g>}
        </svg>{labels?.[skin] ?? option.name}
      </span> };
    })} />
    {active.accents && onAccentChange && <div className="skin-colors">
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
