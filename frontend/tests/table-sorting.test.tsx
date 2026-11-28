// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import DataTable from '../src/components/DataTable';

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
