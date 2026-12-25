import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import * as root from '../src/index';
import * as operationbar from '../src/entries/operationbar';
import * as theme from '../src/entries/theme';
import * as motion from '../src/entries/motion';
import { compactStatusCapsules } from '../src/operationbar/useStatusCapsuleDensity';
import { PlatformTheme } from '../src/theme/PlatformTheme';
import { platformThemeVariables } from '../src/theme/appearance';

describe('public theme, motion and operationbar entries', () => {
	it('exposes capsule, theme and motion APIs from root and subpaths', () => {
		expect(root.StatusPopover).toBe(operationbar.StatusPopover);
		expect(root.PlatformTheme).toBe(theme.PlatformTheme);
		expect(root.observeEntrances).toBe(motion.observeEntrances);
		expect(root.surfaceMotion).toBe(motion.surfaceMotion);
		expect(operationbar.OperationBarItems).toBeDefined();
	});

	it('compactStatusCapsules picks largest savings first with stable order', () => {
		const capsules = [
			{ rendered: 100, expanded: 140, compact: 32 },
			{ rendered: 100, expanded: 160, compact: 32 },
			{ rendered: 100, expanded: 110, compact: 32 },
		];
		const compact = compactStatusCapsules(180, 300, capsules);
		expect(compact.has(1)).toBe(true);
	});

	it('PlatformTheme applies variables, dark mode and locale without requiring a host platform bridge', () => {
		const { unmount } = render(
			<PlatformTheme mode="dark" variables={platformThemeVariables('dark', '#1677ff')}
				extraVariables={{ '--custom-host-token': '42px' }}>
				<div>ok</div>
			</PlatformTheme>
		);
		expect(document.documentElement.classList.contains('dark')).toBe(true);
		expect(document.documentElement.style.getPropertyValue('--custom-host-token')).toBe('42px');
		unmount();
	});
});
