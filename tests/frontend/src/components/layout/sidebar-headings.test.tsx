// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import SidebarNav from '../../../../../frontend/src/components/layout/SidebarNav';

afterEach(cleanup);

it('breaks four-to-six Han characters into two lines while keeping each complete group name', () => {
	const headings = [
		{ label: '内容管理', lines: ['内容', '管理'] },
		{ label: '构建与发布', lines: ['构建', '与发布'] },
		{ label: '平台级管理台', lines: ['平台级', '管理台'] },
		{ label: 'Site settings', lines: [] }
	];
	const groups = headings.map(({ label }, index) => ({
		key: String(index), label, items: [{ label: `Item ${index}`, to: `/item-${index}` }]
	}));
	const { rerender } = render(<SidebarNav groups={groups} selected={null} compact label="Sidebar" />, {
		wrapper: MemoryRouter
	});
	for (const { label, lines } of headings) {
		const heading = screen.getByRole('list', { name: label }).previousElementSibling;
		expect(heading?.textContent).toBe(label);
		expect(Array.from(heading!.querySelectorAll('.sidebar-group-line'), (line) => line.textContent)).toEqual(lines);
	}
	rerender(<SidebarNav groups={groups} selected={null} compact={false} label="Sidebar" />);
	for (const { label } of headings) expect(screen.getByText(label)).toBeDefined();
});
