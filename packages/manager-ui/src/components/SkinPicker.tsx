import { Segmented } from "antd";
import { useId } from "react";
import { platformSkins, platformThemeVariables, type PlatformSkin } from "../theme/appearance";

export function SkinPicker({ value = "standard", onChange, label = "深色皮肤", labels = { standard: "标准深色", "navy-tech": "科技深蓝" }, disabled }: {
  value?: PlatformSkin; onChange: (skin: PlatformSkin) => void; label?: string;
  labels?: Record<PlatformSkin, string>; disabled?: boolean;
}) {
  const name = useId();
  return <Segmented<PlatformSkin> name={name} aria-label={label} disabled={disabled} value={value} onChange={onChange}
    options={platformSkins.map(skin => {
      const v = platformThemeVariables("dark", undefined, skin);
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
    })} />;
}
