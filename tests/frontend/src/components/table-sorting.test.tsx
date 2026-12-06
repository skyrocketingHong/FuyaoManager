// @vitest-environment jsdom
import { useState, type Key } from 'react';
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

it.each([false, true])('animates only the target local table through Ant Design sorting with reduced motion %s', (reduced) => {
	const readMedia = window.matchMedia.bind(window);
	const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
		const result = readMedia(query);
		return query === '(prefers-reduced-motion: reduce)' ? { ...result, matches: reduced } : result;
	});
	const rows = [{ id: 'b', name: 'Beta' }, { id: 'a', name: 'Alpha' }];
	const onSort = vi.fn();
	const onManualSort = vi.fn();
	render(
		<>
			<DataTable rowKey="id" scrollLabel="Local records" pagination={false} dataSource={rows}
				onChange={onSort} columns={[{ title: 'Name', dataIndex: 'name' }]} />
			<DataTable rowKey="id" scrollLabel="Manual records" pagination={false} dataSource={rows}
				manualSorting onChange={onManualSort} columns={[{ title: 'Name', dataIndex: 'name', sorter: true }]} />
		</>
	);
	const local = screen.getByRole('region', { name: 'Local records' });
	const manual = screen.getByRole('region', { name: 'Manual records' });
	const header = within(local).getByRole('columnheader', { name: 'Name' });
	const beta = within(local).getByText('Beta').closest('tr')!;
	const nativeBounds = Element.prototype.getBoundingClientRect;
	const bounds = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
		if (this === local || this === manual) return new DOMRect(0, 0, 600, 400);
		if (this instanceof HTMLTableRowElement && this.dataset.rowKey) {
			return new DOMRect(0, 40 + this.sectionRowIndex * 40, 600, 40);
		}
		return nativeBounds.call(this);
	});
	const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
	const animations: { node: Element; frames: Keyframe[]; duration: number }[] = [];
	Object.defineProperty(Element.prototype, 'animate', {
		configurable: true,
		value: function (this: Element, frames: Keyframe[], { duration }: { duration: number }) {
			animations.push({ node: this, frames, duration });
			return { cancel() {} };
		}
	});
	try {
		fireEvent.click(header, { detail: 1 });
		expect(onSort).toHaveBeenCalledTimes(1);
		expect(header.getAttribute('aria-sort')).toBe('ascending');
		expect(within(local).getByText('Beta').closest('tr')).toBe(beta);
		expect(animations).toHaveLength(2);
		const betaMotion = animations.find(({ node }) => node === beta);
		if (reduced) {
			expect(betaMotion).toMatchObject({ frames: [{ opacity: 0.75 }, { opacity: 1 }], duration: 150 });
			expect(betaMotion?.frames.every((frame) => frame.translate === undefined)).toBe(true);
		} else {
			expect(betaMotion).toMatchObject({
				frames: [{ translate: '0px -40px' }, { translate: 'none' }],
				duration: 180
			});
		}

		header.focus();
		fireEvent.keyDown(header, { key: 'Enter', keyCode: 13 });
		expect(onSort).toHaveBeenCalledTimes(2);
		expect(header.getAttribute('aria-sort')).toBe('descending');
		expect(document.activeElement).toBe(header);
		expect(animations.slice(2).map(({ duration }) => duration)).toEqual([150, 150]);
		fireEvent.click(within(manual).getByRole('columnheader', { name: 'Name' }), { detail: 1 });
		expect(onManualSort).toHaveBeenCalledTimes(1);
		expect(animations).toHaveLength(4);
		expect(animations.every(({ node }) => local.contains(node))).toBe(true);
	} finally {
		media.mockRestore();
		bounds.mockRestore();
		if (originalAnimate) Object.defineProperty(Element.prototype, 'animate', originalAnimate);
		else Reflect.deleteProperty(Element.prototype, 'animate');
	}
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

it('expands keyed child rows from their parent and collapses them without leaving interactive copies', () => {
	const data = [
		{ id: 'parent', name: 'Parent', children: [{ id: 'one', name: 'First child' }, { id: 'two', name: 'Second child' }] },
		{ id: 'next', name: 'Next' }
	];
	function TreeTable() {
		const [expanded, setExpanded] = useState<readonly Key[]>([]);
		return <DataTable rowKey="id" scrollLabel="Tree rows" pagination={false} dataSource={data}
			columns={[{ title: 'Name', dataIndex: 'name' }]}
			expandable={{ expandedRowKeys: expanded, onExpandedRowsChange: setExpanded }} />;
	}
	const { unmount } = render(<TreeTable />);
	const table = screen.getByRole('region', { name: 'Tree rows' });
	const trigger = within(table).getByRole('button', { expanded: false });
	const nativeBounds = Element.prototype.getBoundingClientRect;
	const bounds = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
		if (this === table) return new DOMRect(0, 0, 600, 400);
		if (this instanceof HTMLTableRowElement) return new DOMRect(0, 40 + this.sectionRowIndex * 40, 600, 40);
		return nativeBounds.call(this);
	});
	const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
	const animations: { element: HTMLElement; frames: Keyframe[] }[] = [];
	Object.defineProperty(Element.prototype, 'animate', {
		configurable: true,
		value: function (this: HTMLElement, frames: Keyframe[]) {
			animations.push({ element: this, frames });
			return { cancel() {} };
		}
	});
	try {
		fireEvent.click(trigger, { detail: 1 });
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		expect(document.activeElement).toBe(trigger);
		expect(within(table).getByText('Second child')).toBeDefined();
		expect(animations.find(({ element }) => element.dataset.rowKey === 'two')?.frames[0]).toMatchObject({
			translate: '0px -40px', opacity: 0
		});
		expect(animations.find(({ element }) => element.dataset.rowKey === 'next')?.frames[0].translate).toBe('0px -80px');

		fireEvent.click(trigger, { detail: 1 });
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		expect(within(table).queryByText('Second child')).toBeNull();
		expect(document.activeElement).toBe(trigger);
		const exits = [...document.querySelectorAll<HTMLElement>('.table-row-exit')];
		expect(exits).toHaveLength(2);
		expect(exits.every((exit) => exit.inert && exit.getAttribute('aria-hidden') === 'true')).toBe(true);
		unmount();
		expect(document.querySelector('.table-row-exit')).toBeNull();
	} finally {
		bounds.mockRestore();
		if (originalAnimate) Object.defineProperty(Element.prototype, 'animate', originalAnimate);
		else Reflect.deleteProperty(Element.prototype, 'animate');
	}
});
