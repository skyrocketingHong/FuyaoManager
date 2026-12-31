// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfigProvider, Drawer, Modal } from 'antd';
import { afterEach, expect, it, vi } from 'vitest';
import shell from '../../../../../frontend/src/styles/shell.css?raw';

afterEach(cleanup);

const activeScrim = () => getComputedStyle(document.documentElement).getPropertyValue('--active-scrim');

it('keeps the rc-dialog focus trap and releases the shell tint after a mask click', async () => {
	const cancel = vi.fn();
	const view = (open: boolean) => (
		<ConfigProvider theme={{ token: { motion: false } }}>
			<style>{shell}</style>
			<div className="app-shell">
				<Modal open={open} title="Edit" onCancel={cancel}>Body</Modal>
			</div>
		</ConfigProvider>
	);
	const { rerender } = render(view(true));
	const dialog = await screen.findByRole('dialog', { name: 'Edit' });
	const wrap = dialog.closest<HTMLElement>('.ant-modal-wrap')!;
	const mask = document.querySelector('.ant-modal-mask')!;
	expect(getComputedStyle(wrap).position).toBe('fixed');
	expect(getComputedStyle(dialog).visibility).toBe('visible');
	expect(getComputedStyle(mask).position).toBe('absolute');
	expect(activeScrim()).not.toBe('');
	fireEvent.mouseDown(wrap);
	fireEvent.click(wrap);
	expect(cancel).toHaveBeenCalledOnce();
	rerender(view(false));
	await waitFor(() => expect(activeScrim()).toBe(''));
});

it('anchors the default drawer portal to the shell document', async () => {
	render(<div className="app-shell">
		<style>{shell}</style>
		<Drawer open title="Details">Body</Drawer>
	</div>);
	const drawer = (await screen.findByRole('dialog')).closest('.ant-drawer')!;
	expect(getComputedStyle(drawer).position).toBe('absolute');
	expect(activeScrim()).not.toBe('');
});
