export function readFailureStatus(cause: unknown): number | undefined {
  if (cause && typeof cause === "object" && "status" in cause && typeof cause.status === "number" &&
      Number.isInteger(cause.status) && cause.status >= 400 && cause.status <= 599) return cause.status;
}

export function readFailureCode(cause: unknown): string | undefined {
  if (cause && typeof cause === "object" && "code" in cause && typeof cause.code === "string" &&
      /^[A-Z][A-Z0-9_]{0,63}$/.test(cause.code)) return cause.code;
}

export function isTransientReadFailure(cause: unknown): boolean {
  const status = readFailureStatus(cause);
  return status === undefined || status === 408 || status === 429 || status >= 500;
}

export type ScopedRead<T> = { scope: string; sample: { value: T; at: number } | null; error: string };

export function retainScopedRead<T>(scope: string, previous: ScopedRead<T> | null, failure: unknown): ScopedRead<T> {
  return {
    scope,
    sample: previous?.scope === scope && isTransientReadFailure(failure) ? previous.sample : null,
    error: failure instanceof Error ? failure.message : "读取失败",
  };
}
