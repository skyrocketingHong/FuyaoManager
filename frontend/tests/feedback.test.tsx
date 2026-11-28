// @vitest-environment jsdom
import { useState } from 'react';
import { App as AntApp, ConfigProvider } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useFeedback } from '../src/lib/ui/feedback';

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
