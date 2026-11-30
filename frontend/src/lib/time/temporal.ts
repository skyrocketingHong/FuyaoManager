import type { Temporal as TemporalTypes } from '@js-temporal/polyfill';

declare global {
	var Temporal: typeof TemporalTypes;
}

// The fallback comes from robot-platform/libraries/core/temporal.ts (165a6512).
const nativeTemporal = globalThis.Temporal;
export const Temporal = nativeTemporal ?? (await import('@js-temporal/polyfill')).Temporal;
if (nativeTemporal !== Temporal) {
	Object.defineProperty(globalThis, 'Temporal', { value: Temporal, writable: true, configurable: true });
}

export type { TemporalTypes };
