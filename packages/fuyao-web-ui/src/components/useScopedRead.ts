import { useEffect, useState } from "react";
import { retainScopedRead } from "../core/scopedRead";
import type { ScopedRead } from "../core/scopedRead";

export function useScopedRead<T>(scope: string, read: () => Promise<T>, intervalMs: number) {
  const [result, setResult] = useState<ScopedRead<T> | null>(null);
  useEffect(() => {
    if (!scope) { setResult(null); return; }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const started = performance.now();
      try {
        const value = await read();
        if (alive) setResult({ scope, sample: { value, at: performance.now() }, error: "" });
      } catch (error) {
        if (alive) setResult((previous) => retainScopedRead(scope, previous, error));
      } finally {
        if (alive) timer = setTimeout(() => void poll(), Math.max(0, intervalMs - (performance.now() - started)));
      }
    };
    void poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [scope, read, intervalMs]);
  return result?.scope === scope && scope ? result : null;
}
