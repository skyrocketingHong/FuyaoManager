// @vitest-environment jsdom
import { useState } from 'react';
import { App as AntApp, ConfigProvider } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ActionButton from '../../../../frontend/src/components/ActionButton';
import { useFeedback } from '../../../../frontend/src/lib/ui/feedback';

afterEach(cleanup);

function Source() {
	const feedback = useFeedback();
	return (
		<>
			<button onClick={() => feedback.open({ id: 'save', type: 'error', content: 'Operation failed' })}>Fail</button>
			<button onClick={() => feedback.open({ id: 'save', type: 'success', content: 'Operation saved' })}>Save</button>
		</>
	);
}

it('replaces the channel for one operation and clears notices when only their source leaves', async () => {
	function Harness() {
		const [show, setShow] = useState(true);
		return (
			<ConfigProvider theme={{ token: { motion: false } }}>
				<AntApp>
					<button onClick={() => setShow(false)}>Leave</button>
					{show && <Source />}
				</AntApp>
			</ConfigProvider>
		);
	}
	render(<Harness />);
	fireEvent.click(screen.getByRole('button', { name: 'Fail' }));
	expect((await screen.findByText('Operation failed')).closest('.ant-notification')).not.toBeNull();
	fireEvent.click(screen.getByRole('button', { name: 'Save' }));
	expect((await screen.findByText('Operation saved')).closest('.ant-message')).not.toBeNull();
	await waitFor(() => expect(screen.queryByText('Operation failed')).toBeNull());
	fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
	await waitFor(() => expect(screen.queryByText('Operation saved')).toBeNull());
});

it('retains the action and focus when a disabled reason appears and blocks activation', () => {
	const onClick = vi.fn();
	const { rerender } = render(<ActionButton onClick={onClick}>Deploy</ActionButton>);
	const action = screen.getByRole('button', { name: 'Deploy' });
	action.focus();
	fireEvent.click(action);
	expect(onClick).toHaveBeenCalledOnce();

	rerender(<ActionButton onClick={onClick} disabledReason="Validate the draft first">Deploy</ActionButton>);
	expect(screen.getByRole('button', { name: 'Deploy' })).toBe(action);
	expect(document.activeElement).toBe(action);
	expect(action.getAttribute('aria-disabled')).toBe('true');
	expect(document.getElementById(action.getAttribute('aria-describedby')!)?.textContent).toBe('Validate the draft first');
	fireEvent.click(action);
	expect(onClick).toHaveBeenCalledOnce();

	rerender(<ActionButton onClick={onClick}>Deploy</ActionButton>);
	fireEvent.click(action);
	expect(onClick).toHaveBeenCalledTimes(2);
});
