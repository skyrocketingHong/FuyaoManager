import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const polyfill = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@js-temporal/polyfill', async (importOriginal) => {
	polyfill.load();
	return importOriginal();
});

beforeEach(() => {
	vi.resetModules();
	polyfill.load.mockClear();
});

afterEach(() => vi.unstubAllGlobals());

it('reuses an existing global Temporal without loading the fallback', async () => {
	const native = { Now: {} };
	vi.stubGlobal('Temporal', native);
	const { Temporal } = await import('../../../../../frontend/src/lib/time/temporal');
	expect(Temporal).toBe(native);
	expect(globalThis.Temporal).toBe(native);
	expect(polyfill.load).not.toHaveBeenCalled();
});

it('installs and exports the same usable Temporal fallback when the global is absent', async () => {
	vi.stubGlobal('Temporal', undefined);
	const { Temporal } = await import('../../../../../frontend/src/lib/time/temporal');
	expect(polyfill.load).toHaveBeenCalledOnce();
	expect(globalThis.Temporal).toBe(Temporal);
	expect(globalThis.Temporal.PlainDate.from('2028-02-29').add({ days: 1 }).toString()).toBe('2028-03-01');
});
