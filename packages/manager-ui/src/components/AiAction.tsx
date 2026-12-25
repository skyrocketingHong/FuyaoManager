import { useState, type ReactNode } from "react";
import { Alert, Button } from "antd";
import { Sparkles } from "lucide-react";
import { useUiDefaults } from "./hostDefaults";

export type AiActionProps = {
  label: string;
  title?: ReactNode;
  run: () => Promise<unknown>;
  disabled?: boolean;
  children?: ReactNode;
  icon?: ReactNode;
  formatError?: (error: unknown) => string;
};

/** One-shot AI draft action button with busy and inline warning states; never saves on its own. */
export function AiAction({ label, title, run, disabled, children, icon, formatError }: AiActionProps) {
  const defaults = useUiDefaults();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const formatFailure = formatError ?? defaults.formatAiError;

  async function click() {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await run();
    } catch (error) {
      const message = formatFailure ? formatFailure(error) : undefined;
      setFailure(message || defaults.labels?.aiFailed || "AI 操作失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ai-action">
      <Button
        size="small"
        loading={busy}
        disabled={disabled || busy}
        onClick={() => void click()}
        aria-label={label}
        icon={!busy ? (icon ?? defaults.icons?.sparkles ?? <Sparkles size={16} aria-hidden="true" />) : undefined}
      >
        {children ?? label}
      </Button>
      {failure && <Alert type="warning" showIcon title={title} description={failure} />}
    </div>
  );
}
