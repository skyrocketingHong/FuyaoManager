// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import DataTable, { compareTableValues } from '../../../../frontend/src/components/DataTable';
import { Temporal } from '../../../../frontend/src/lib/time/temporal';

afterEach(cleanup);

it('cycles ascending, descending and the original order for local rows', () => {
	render(<DataTable rowKey="id" pagination={false} dataSource={[
		{ id: 'b', name: 'Beta' }, { id: 'a', name: 'Alpha' }
	]} columns={[{ title: 'Name', dataIndex: 'name' }]} />);
	const header = screen.getByRole('columnheader', { name: /Name/ });
	const names = () => within(screen.getAllByRole('rowgroup')[1]).getAllByRole('row').map((row) => row.textContent);
	expect(names()).toEqual(['Beta', 'Alpha']);
	fireEvent.click(header);
	expect(header.getAttribute('aria-sort')).toBe('ascending');
	expect(names()).toEqual(['Alpha', 'Beta']);
	fireEvent.click(header);
	expect(header.getAttribute('aria-sort')).toBe('descending');
	expect(names()).toEqual(['Beta', 'Alpha']);
	fireEvent.click(header);
	expect(header.getAttribute('aria-sort')).toBeNull();
	expect(names()).toEqual(['Beta', 'Alpha']);
});

it('sorts equivalent zoned timestamps at nanosecond precision', () => {
	const later = '2026-01-02T00:00:00.000000002+08:00';
	const earlier = '2026-01-01T16:00:00.000000001Z';
	render(<DataTable rowKey="id" pagination={false} dataSource={[
		{ id: 'later', timestamp: later }, { id: 'earlier', timestamp: earlier }
	]} columns={[{ title: 'Updated', dataIndex: 'timestamp' }]} />);
	fireEvent.click(screen.getByRole('columnheader', { name: /Updated/ }));
	const rows = within(screen.getAllByRole('rowgroup')[1]).getAllByRole('row');
	expect(rows.map((row) => row.textContent)).toEqual([earlier, later]);
});

it('interprets a legacy offsetless timestamp in the system time zone', () => {
	const timezone = vi.spyOn(Temporal.Now, 'timeZoneId').mockReturnValue('Asia/Shanghai');
	try {
		expect(compareTableValues('2026-01-02T00:00:00', '2026-01-01T16:00:00Z')).toBe(0);
	} finally {
		timezone.mockRestore();
	}
});

it('moves the accessible scroll region from the table content to its fixed body', () => {
	const rows = [{ id: 'a', name: 'Alpha' }];
	const columns = [{ title: 'Name', dataIndex: 'name' }];
	const { rerender } = render(
		<DataTable rowKey="id" scrollLabel="Records" pagination={false} dataSource={rows} columns={columns} />
	);
	const content = screen.getByRole('region', { name: 'Records' });
	expect(content.classList.contains('ant-table-content')).toBe(true);
	expect(content.tabIndex).toBe(0);
	rerender(
		<DataTable rowKey="id" scrollLabel="Records" pagination={false} dataSource={rows} columns={columns} scroll={{ y: 120 }} />
	);
	const body = screen.getByRole('region', { name: 'Records' });
	expect(body.classList.contains('ant-table-body')).toBe(true);
	expect(body.tabIndex).toBe(0);
	expect(content.hasAttribute('role')).toBe(false);
});
