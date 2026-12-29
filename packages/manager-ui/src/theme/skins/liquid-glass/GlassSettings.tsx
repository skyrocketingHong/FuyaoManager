import { useEffect, useMemo, useRef, useState } from "react";
import { ColorPicker, ConfigProvider, Input, InputNumber, Popover, Segmented, Select, Slider, Switch } from "antd";
import { ActionButton as Button } from "../../../components/ActionButton";
import { ProgressBar } from "../../../components/ProgressBar";
import { SkinScope } from "../../PlatformTheme";
import { platformThemeVariables, type EffectLevel, type PlatformThemeMode } from "../../appearance";
import {
  glassBounds,
  glassGroups,
  glassPreset,
  hex,
  normalizeGlass,
  type GlassGroup,
  type GlassProfile,
} from "./profile";
import { glassLabels, type GlassLabel } from "./labels";
import { GlassBackdrop } from "./surfaces";
import "./settings.css";

type Props = {
  value?: GlassProfile;
  accent?: string;
  mode: PlatformThemeMode;
  effects?: EffectLevel;
  disabled?: boolean;
  label?: (key: GlassLabel) => string;
  onApply: (profile: GlassProfile) => void | Promise<void>;
};
const units: Record<string, string> = {
  blur: "px",
  rim: "px",
  radius: "px",
  spread: "px",
  depth: "px",
  width: "px",
  softness: "px",
  parallax: "px",
  travel: "px",
  lag: "ms",
  navigation: "ms",
  popup: "ms",
  capsule: "ms",
  page: "ms",
  stagger: "ms",
  angle: "°",
};
const options = (values: string[]) => values.map((label, value) => ({ label, value }));
const defaults = normalizeGlass();
const defaultLabel = (key: GlassLabel) => glassLabels[key];
const identity = (value: GlassProfile) => JSON.stringify(value);

function Preview({
  value,
  accent,
  mode,
  effects,
  label: t = defaultLabel,
  caption,
}: Omit<Props, "onApply"> & { caption: string }) {
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState(0);
  const charge = tab ? 31 : 76;
  const curve = tab
    ? "M0 12L31 9L50 22L92 16L132 28L157 23L178 32L210 37"
    : "M0 39L31 17L50 29L92 7L132 21L157 13L178 20L210 4";
  const host = useRef<HTMLDivElement>(null);
  const vars = useMemo(
    () => platformThemeVariables(mode, accent, "liquid-glass", null, effects, value),
    [mode, accent, effects, value],
  );
  useEffect(() => {
    const el = host.current!;
    const read = () => setStatus(el.querySelector<HTMLElement>(".glass-preview")?.dataset.glassRender ?? "");
    read();
    el.addEventListener("glassrender", read);
    return () => el.removeEventListener("glassrender", read);
  }, []);
  const [backend, level, playing, hw, solid, lens, wallpaper] = status.split("/");
  const reason =
    solid === "true"
      ? "opaque"
      : hw === "false"
        ? "noHardware"
        : level === "static"
          ? "static"
          : level === "light"
            ? "economy"
            : lens === "false"
              ? "noLens"
              : backend === "css"
                ? "unavailable"
                : undefined;
  return (
    <div ref={host} className="mui-glass-sample">
      <strong>{caption}</strong>
      <SkinScope className="glass-preview" mode={mode} variables={vars}>
        <GlassBackdrop />
        <section className="glass-preview-panel">
          <Segmented
            aria-label={t("preview")}
            value={tab}
            onChange={setTab}
            options={options([t("sample"), t("alert")])}
          />
          <div className="glass-preview-reading">
            <div className="mui-glass-sample-line">
              <span>{t("battery")}</span>
              <strong>{charge}%</strong>
            </div>
            <ProgressBar label={t("battery")} percent={charge} status={tab ? "exception" : "normal"} />
            <svg viewBox="0 0 210 46" className="glass-preview-chart" aria-hidden="true">
              <path fill="currentColor" fillOpacity=".12" d={curve + "V46H0Z"} />
              <path fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" d={curve} />
            </svg>
          </div>
          <Input aria-label={t("sampleInput")} placeholder={t("sampleInput")} allowClear />
          <table>
            <thead>
              <tr>
                <th>{t("sampleName")}</th>
                <th>{t("sampleState")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t("battery")}</td>
                <td>{tab ? t("alert") : t("available")}</td>
              </tr>
            </tbody>
          </table>
          <div className="mui-glass-sample-line">
            <label>
              <Switch defaultChecked aria-label={t("alert")} />
              {t("alert")}
            </label>
            <Popover trigger="click" content={t("previewMessage")}>
              <Button type="primary">{t("details")}</Button>
            </Popover>
          </div>
        </section>
      </SkinScope>
      {backend && (
        <small>
          {[
            t(backend as GlassLabel),
            reason && t(reason),
            playing === "false" && t(wallpaper === "false" ? "noScene" : "fallback"),
          ]
            .filter(Boolean)
            .join(" / ")}
        </small>
      )}
    </div>
  );
}

/** Controlled persistence. The local editor never publishes draft variables to the document. */
export function GlassSettings({ value, mode, accent, effects, label: t = defaultLabel, disabled, onApply }: Props) {
  const saved = useMemo(() => normalizeGlass(value), [value]);
  const [draft, setDraft] = useState<GlassProfile>();
  const [start, setStart] = useState("");
  const [group, setGroup] = useState<GlassGroup>(mode);
  const [view, setView] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = draft ?? saved;
  const changed = identity(current) !== identity(saved);
  useEffect(() => {
    if (!changed && draft) setDraft(undefined);
  }, [changed, draft]);
  const conflict = changed && start !== identity(saved);
  const edit = (next: GlassProfile) => {
    if (!changed) setStart(identity(saved));
    setFailed(false);
    setDraft(identity(next) === identity(saved) ? undefined : next);
  };
  const cancel = () => {
    setDraft(undefined);
    setFailed(false);
  };
  async function apply() {
    if (!changed || busy || conflict || disabled) return;
    setBusy(true);
    try {
      await onApply(current);
      cancel();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const activeMode = group === "light" || group === "dark" ? group : mode;
  const scenes = t("wallpapers").split("|");
  const picks: Record<string, string[]> = {
    wallpaper: scenes,
    login: [...scenes, t("same")],
    colorMode: t("colorModes").split("|"),
    ink: t("inks").split("|"),
    quality: t("qualities").split("|"),
    fps: t("rates").split("|"),
  };
  const preset = [0, 1, 2, 3, 4].find((i) => identity(glassPreset(i, current)) === identity(current)) ?? 5;
  const preview = { label: t, accent, effects };
  return (
    <div className="mui-glass-editor">
      <div className="mui-glass-editor-head">
        <strong>{t("glass")}</strong>
        <Select
          aria-label={t("presets")}
          value={preset}
          disabled={disabled || busy}
          options={options(t("presetList").split("|")).map((o) => ({ ...o, disabled: o.value === 5 }))}
          onChange={(i) => edit(glassPreset(i, current))}
        />
        <Select<GlassGroup>
          aria-label={t("glass")}
          value={group}
          onChange={setGroup}
          options={glassGroups.map((g) => ({ value: g, label: t(g) }))}
        />
        {(group === "light" || group === "dark") && (
          <Button
            disabled={disabled || busy}
            onClick={() => edit({ ...current, [group]: { ...current[group === "light" ? "dark" : "light"] } })}
          >
            {t("copy")}
          </Button>
        )}
      </div>
      <div className="mui-glass-editor-body">
        <ConfigProvider componentDisabled={disabled || busy}>
          <div className="mui-glass-fields">
            {Object.entries(glassBounds[group]).map(([name, [min, max, initial]]) => {
              const title = t(name === "quality" ? "qualityLevel" : (name as GlassLabel));
              const setting = (current[group] as Record<string, number>)[name];
              const set = (n: number) => {
                if (n < min || n > max || !Number.isInteger(n)) return;
                const values = { ...current[group], [name]: n };
                if ("thin" in values && values.thin > values.dense) {
                  if (name === "thin") values.dense = n;
                  else values.thin = n;
                }
                edit({ ...current, [group]: values });
              };
              const multiplier = ["edge", "power", "smoothing"].includes(name) ? 100 : 1;
              const unit = multiplier === 100 ? "×" : (units[name] ?? "%");
              const locked =
                !!disabled ||
                busy ||
                (name === "density" && !!current.reading.autoDensity) ||
                (name === "threshold" && current.reading.ink !== 1) ||
                (name === "radius" && !!current.optics.autoRadius) ||
                (name === "color" && current.scene.colorMode !== 2);
              return (
                <div key={group + name} className="mui-glass-field">
                  <span>{title}</span>
                  {picks[name] ? (
                    <Select aria-label={title} value={setting} options={options(picks[name])} onChange={set} />
                  ) : max === 1 ? (
                    <Switch aria-label={title} checked={!!setting} onChange={(checked) => set(+checked)} />
                  ) : max === 0xffffff ? (
                    <ColorPicker
                      disabledAlpha
                      disabled={locked}
                      format="hex"
                      value={hex(setting)}
                      onChange={(color) => set(parseInt(color.toHex(), 16))}
                    >
                      <Button disabled={locked} aria-label={title}>
                        {hex(setting)}
                      </Button>
                    </ColorPicker>
                  ) : (
                    <div className="mui-glass-range">
                      <Slider
                        ariaLabelForHandle={title}
                        min={min}
                        max={max}
                        value={setting}
                        disabled={locked}
                        tooltip={{ formatter: (n) => String((n ?? 0) / multiplier) + unit }}
                        onChange={set}
                      />
                      <InputNumber
                        aria-label={title + " (" + unit + ")"}
                        min={min / multiplier}
                        max={max / multiplier}
                        step={1 / multiplier}
                        disabled={locked}
                        suffix={unit}
                        value={setting / multiplier}
                        onChange={(n) => n !== null && set(Math.round(n * multiplier))}
                      />
                    </div>
                  )}
                  <Button
                    type="text"
                    size="small"
                    aria-label={t("reset") + " " + title}
                    title={t("reset")}
                    disabled={disabled || busy || setting === initial}
                    onClick={() => set(initial)}
                  >
                    ↺
                  </Button>
                </div>
              );
            })}
            <small>{t("protect")}</small>
          </div>
        </ConfigProvider>
        <div className="glass-previews">
          <Segmented
            aria-label={t("preview")}
            options={options([t("preview"), t("compare"), t("before")])}
            value={view}
            onChange={setView}
          />
          <div className="mui-glass-comparison">
            <Preview
              {...preview}
              value={view === 2 ? saved : current}
              mode={view === 1 ? "light" : activeMode}
              caption={view === 2 ? t("current") : t(view === 1 || activeMode === "light" ? "day" : "night")}
            />
            {view > 0 && (
              <Preview
                {...preview}
                value={current}
                mode={view === 1 ? "dark" : activeMode}
                caption={view === 2 ? t("draft") : t("night")}
              />
            )}
          </div>
        </div>
      </div>
      <div className="mui-glass-editor-actions">
        <Button disabled={disabled || busy} onClick={() => edit({ ...current, [group]: defaults[group] })}>
          {t("resetGroup")}
        </Button>
        <Button disabled={disabled || busy} onClick={() => edit(defaults)}>
          {t("resetAll")}
        </Button>
        <span role="status">{conflict ? t("conflict") : failed ? t("error") : changed ? t("changed") : ""}</span>
        <Button disabled={!changed || busy} onClick={cancel}>
          {t("cancel")}
        </Button>
        <Button type="primary" disabled={disabled || !changed || conflict} loading={busy} onClick={apply}>
          {t("apply")}
        </Button>
      </div>
    </div>
  );
}
