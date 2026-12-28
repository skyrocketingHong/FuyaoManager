import { DeviceFacts } from "../src/components/DeviceFacts";
import { LogDetails } from "../src/components/LogTable";
import { EventList } from "../src/components/EventList";
import { readFileSync } from 'node:fs';
import { createRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ActionButton } from '../src/components/ActionButton';
import { LoadMore } from '../src/components/LoadMore';
import { Panel, TablePanel } from '../src/components/Panel';
import { DataTable } from '../src/components/DataTable';
import { TableText, TextTable } from '../src/components/TableText';
import { DriverTable } from '../src/components/DriverTable';
import { PageHeaderProvider, PageTabs, usePageHeader, usePageHeaderContent } from '../src/components/HeaderSlots';
import { VersionBadge } from '../src/components/VersionBadge';
import { VersionText } from '../src/components/VersionText';
import { StatusPopover } from '../src/operationbar/StatusPopover';
import { ProgressBar } from '../src/components/ProgressBar';

describe('ActionButton', () => {
	it('uses native disabled button in default disable blockMode', () => {
		const onClick = vi.fn();
		render(<ActionButton disabledReason="需要管理员权限" onClick={onClick}>部署</ActionButton>);
		const button = screen.getByRole('button', { name: /部\s*署/ }) as HTMLButtonElement;
		expect(button.disabled).toBe(true);
		expect(document.querySelector('.action-button-hint')).toBeTruthy();
	});

	it('keeps aria-disabled and swallows clicks in aria blockMode, calling onTrigger on allowed clicks', () => {
		const onClick = vi.fn();
		const onTrigger = vi.fn();
		const { rerender } = render(<ActionButton blockMode="aria" disabledReason="缺少权限" onClick={onClick} onTrigger={onTrigger}>发布</ActionButton>);
		const button = screen.getByRole('button', { name: /发\s*布/ }) as HTMLButtonElement;
		expect(button.disabled).toBe(false);
		expect(button.getAttribute('aria-disabled')).toBe('true');
		fireEvent.click(button);
		expect(onClick).not.toHaveBeenCalled();
		expect(onTrigger).not.toHaveBeenCalled();
		rerender(<ActionButton blockMode="aria" onClick={onClick} onTrigger={onTrigger}>发布</ActionButton>);
		fireEvent.click(screen.getByRole('button', { name: /发\s*布/ }));
		expect(onTrigger).toHaveBeenCalledTimes(1);
		expect(onClick).toHaveBeenCalledTimes(1);
	});
});

describe('LoadMore', () => {
	it('renders button, loading and final count states with custom labels', () => {
		const onLoad = vi.fn();
		const labels = { loadMore: 'Load more', loading: 'Loading', allLoaded: (n: number) => `All ${n}` };
		const { rerender } = render(<LoadMore active loading={false} onLoad={onLoad} rows={[{}]} labels={labels} />);
		fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
		expect(onLoad).toHaveBeenCalledTimes(1);
		rerender(<LoadMore active loading onLoad={onLoad} rows={[{}]} labels={labels} />);
		expect(screen.getByText('Loading')).toBeTruthy();
		rerender(<LoadMore active={false} loading={false} onLoad={onLoad} rows={[{}, {}]} labels={labels} />);
		expect(screen.getByText('All 2')).toBeTruthy();
	});
});

describe('Panel and DataTable classic layout', () => {
	it('classic Panel renders region heading and flush control', () => {
		render(<Panel layout="classic" title="站点状态">内容区</Panel>);
		expect(screen.getByRole('region', { name: '站点状态' })).toBeTruthy();
		expect(screen.getByRole('heading', { name: '站点状态', level: 2 })).toBeTruthy();
		expect(document.querySelector('.panel-body')?.textContent).toBe('内容区');
	});

	it('classic TablePanel publishes heading block and binds contentRef', () => {
		const ref = createRef<HTMLDivElement>();
		const { unmount } = render(<TablePanel layout="classic" title="版本列表" contentRef={ref}><div className="data-table" /></TablePanel>);
		const content = document.querySelector<HTMLElement>('.table-panel-content')!;
		expect(ref.current).toBe(content);
		expect(content.style.getPropertyValue('--panel-heading-block')).toMatch(/px$/);
		unmount();
		expect(ref.current).toBeNull();
	});

	it.each([DataTable, TextTable])('respects per-column sorters, nested values and unsortable cells', (Table) => {
		const rows = [{ id: 'a', reading: { value: 10 } }, { id: 'b', reading: { value: 2 } }];
		const { container } = render(<Table rowKey="id" pagination={false} dataSource={rows} columns={[
			{ title: 'Reading', dataIndex: ['reading', 'value'] },
			{ title: 'ID', dataIndex: 'id', sorter: false },
			{ title: 'Label', sorter: (a, b) => a.id.localeCompare(b.id), render: (_, row) => row.id.toUpperCase() },
			{ title: 'Actions', render: () => 'Edit' }
		]} />);
		const first = () => container.querySelector('.data-table tbody tr')?.getAttribute('data-row-key');
		const reading = screen.getByRole('columnheader', { name: 'Reading' });
		fireEvent.keyDown(reading, { key: 'Enter', keyCode: 13 });
		expect(first()).toBe('b');
		for (const name of ['ID', 'Actions']) {
			const cell = screen.getByRole('columnheader', { name });
			expect(cell.querySelector('.ant-table-column-sorter')).toBeNull();
			fireEvent.click(cell);
			expect(first()).toBe('b');
		}
		fireEvent.click(screen.getByRole('columnheader', { name: 'Label' }));
		expect(first()).toBe('a');
		expect(reading.getAttribute('aria-sort')).toBeNull();
	});

	it('keeps server order and allows only explicitly sortable headers under manualSorting', () => {
		const rows = [{ id: 'b' }, { id: 'a' }];
		const onChange = vi.fn();
		const { container } = render(<TextTable rowKey="id" manualSorting pagination={false} dataSource={rows}
			onChange={onChange} columns={[{ title: 'ID', dataIndex: 'id' }, { title: 'Remote', key: 'sort', sorter: true }]} />);
		fireEvent.click(screen.getByRole('columnheader', { name: 'ID' }));
		expect(onChange).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole('columnheader', { name: 'Remote' }));
		expect(onChange.mock.calls[0][2]).toMatchObject({ columnKey: 'sort', order: 'ascend' });
		expect(container.querySelector('tbody tr')?.textContent).toBe('b');
	});

	it('cycles the lightweight driver table without changing source indices, row state or the input order', () => {
		const rows = [{ id: 'a', value: 10 }, { id: 'b', value: 2 }];
		const { container } = render(<DriverTable rows={rows} rowKey={row => row.id} empty="Empty" label="Samples"
			columns={[
				{ key: 'value', title: 'Reading', dataIndex: 'value', render: (_, row) => row.value },
				{ key: 'id', title: 'ID', dataIndex: 'id', sorter: false, render: (_, row, i) => row.id + i },
			]} />);
		const button = screen.getByRole('button', { name: 'Reading' });
		expect(screen.queryByRole('button', { name: 'ID' })).toBeNull();
		const original = container.querySelector('tbody tr');
		fireEvent.click(button);
		expect(button.closest('th')?.getAttribute('aria-sort')).toBe('ascending');
		expect(container.querySelector('tbody tr')?.textContent).toBe('2b1');
		fireEvent.click(button);
		expect(button.closest('th')?.getAttribute('aria-sort')).toBe('descending');
		expect(container.querySelector('tbody tr')).toBe(original);
		fireEvent.click(button);
		expect(button.closest('th')?.getAttribute('aria-sort')).toBeNull();
		expect(rows.map(row => row.id)).toEqual(['a', 'b']);
	});

	it('DataTable cycles three-state sort and renders loadMore footer', () => {
		const rows = [{ id: 'b', name: 'Beta' }, { id: 'a', name: 'Alpha' }];
		render(<DataTable rowKey="id" pagination={false} textWrap={false} loadMore={{ active: true, loading: false, onLoad: () => {}, scrollLabel: '列表' }}
			dataSource={rows} columns={[{ title: 'Name', dataIndex: 'name' }]} />);
		const header = screen.getByRole('columnheader', { name: /Name/ });
		const names = () => within(screen.getAllByRole('rowgroup')[1]).getAllByRole('row').map((r) => r.textContent);
		fireEvent.click(header);
		expect(header.getAttribute('aria-sort')).toBe('ascending');
		fireEvent.click(header);
		expect(header.getAttribute('aria-sort')).toBe('descending');
		fireEvent.click(header);
		expect(header.getAttribute('aria-sort')).toBeNull();
		expect(names()).toEqual(['Beta', 'Alpha']);
		expect(screen.getByRole('region', { name: '列表' })).toBeTruthy();
		expect(document.querySelector('.table-load-more')).toBeTruthy();
	});
});

function Probe({ scopeLabel }: { scopeLabel: string }) {
	const content = usePageHeaderContent();
	return <output data-testid={`probe-${scopeLabel}`}>{content?.leading ?? 'empty'}</output>;
}

function Publisher({ label, scopeKey }: { label: string; scopeKey?: string }) {
	void scopeKey;
	usePageHeader({ leading: label });
	return null;
}

describe('HeaderSlots', () => {
	it('scopes top-bar registrations by provider scope and cleans up on unmount', () => {
		function Consumer() {
			const [show, setShow] = useState(true);
			return (
				<>
					<button onClick={() => setShow(false)}>hide</button>
					{show && <Publisher label="筛选 A" />}
					<Probe scopeLabel="current" />
				</>
			);
		}
		render(<PageHeaderProvider scope="page-a"><Consumer /></PageHeaderProvider>);
		expect(screen.getByTestId('probe-current').textContent).toBe('筛选 A');
		fireEvent.click(screen.getByText('hide'));
		expect(screen.getByTestId('probe-current').textContent).toBe('empty');
	});

	it('keeps the user scroll position when options are recreated', () => {
		const content = (value: string) => <div className="topbar-main">
			<PageTabs value={value} options={[{ label: '一', value: 'a' }, { label: '二', value: 'b' }]} onChange={vi.fn()} />
		</div>;
		const { container, rerender } = render(content('a'));
		const viewport = container.firstElementChild as HTMLElement;
		Object.defineProperties(viewport, { clientWidth: { value: 120 }, scrollWidth: { value: 320 } });
		viewport.querySelectorAll('label').forEach(label => {
			label.getBoundingClientRect = () => new DOMRect(-50, 0, 40, 32);
		});
		viewport.scrollLeft = 100;
		rerender(content('a'));
		expect(viewport.scrollLeft).toBe(100);
		rerender(content('b'));
		expect(viewport.scrollLeft).toBeLessThan(100);
	});

	it('keeps the full text available for scrolling until dismissed', async () => {
		render(<TableText full="长内容">摘要</TableText>);
		const label = screen.getByText('摘要');
		fireEvent.focus(label);
		const popup = await screen.findByText('长内容');
		fireEvent.pointerDown(popup);
		fireEvent.blur(label, { relatedTarget: popup });
		expect(popup.closest('.ant-tooltip-hidden')).toBeNull();
		fireEvent.keyDown(popup, { key: 'Escape' });
		await vi.waitFor(() => expect(popup.closest('.ant-tooltip-hidden') || !popup.isConnected).toBeTruthy());
	});

	it('PageTabs calls onChange with selected value', () => {
		const onChange = vi.fn();
		render(<PageTabs value="all" ariaLabel="状态页签" options={[{ label: '全部', value: 'all' }, { label: '已发布', value: 'live' }]} onChange={onChange} />);
		fireEvent.click(screen.getByText('已发布'));
		expect(onChange).toHaveBeenCalledWith('live');
	});
});

describe('VersionBadge', () => {
	it('renders version text and opens details dialog on click', async () => {
		render(<VersionBadge version="1A1" label="构建" tableTitle="构建详情" popoverLabel="版本 1A1 详情" details={<span>提交 abc</span>} />);
		const trigger = screen.getByRole('button', { name: /1A1/ });
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		fireEvent.click(trigger);
		const dialogs = await screen.findAllByRole('dialog');
		expect(dialogs.some((d) => d.textContent?.includes('提交 abc'))).toBe(true);
		expect(<VersionText>{null}</VersionText>).toBeTruthy();
	});
});

describe('sidebar version capsule', () => {
	const styles = readFileSync('src/styles/version-capsule.css', 'utf8');

	function Capsule({ compact, version }: { compact: boolean; version: string }) {
		const [open, setOpen] = useState(false);
		return <div className={compact ? 'sidebar-version sidebar-version--compact' : 'sidebar-version'}>
			<style>{styles}</style>
			<StatusPopover className="version-capsule" placement="topLeft" open={open} onOpenChange={setOpen}
				label={`版本 ${version}`} content={<VersionText>{version}</VersionText>}>
				<span>平台</span><VersionText>{version}</VersionText>
			</StatusPopover>
		</div>;
	}

	it.each([true, false])('keeps the stacked number and source stable during click feedback (compact=%s)', async (compact) => {
		render(<Capsule compact={compact} version="27.12.9" />);
		const trigger = screen.getByRole('button', { name: '版本 27.12.9' });
		const source = within(trigger).getByText('平台');
		const number = trigger.querySelector('.version-text')!;
		const check = () => {
			expect(getComputedStyle(source).display === 'none').toBe(compact);
			expect(trigger.querySelector('.version-text')).toBe(number);
			expect(number.textContent).toBe('27.12.9');
			expect(number.querySelector('.version-major')?.textContent).toBe('27');
			expect(number.querySelector('.version-rest')?.textContent).toBe('12.9');
			expect(getComputedStyle(number.querySelector('.version-rest')!).display).toBe('block');
		};
		check();
		// Ant Design prepends a wave holder while its click animation runs.
		trigger.prepend(document.createElement('div'));
		fireEvent.click(trigger);
		const dialog = await screen.findByRole('dialog');
		expect(within(dialog).getByText('27.12.9')).toBeTruthy();
		check();
		fireEvent.keyDown(dialog, { key: 'Escape' });
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		check();
	});

	it('omits the second line for a year alone and keeps the full suffix for longer versions', () => {
		const { rerender } = render(<Capsule compact version="27" />);
		const trigger = screen.getByRole('button', { name: '版本 27' });
		expect(trigger.querySelector('.version-major')?.textContent).toBe('27');
		expect(trigger.querySelector('.version-rest')).toBeNull();
		rerender(<Capsule compact version="27.0.0-beta.1+ci.2" />);
		expect(trigger.querySelector('.version-rest')?.textContent).toBe('0.0-beta.1+ci.2');
		expect(trigger.getAttribute('aria-label')).toBe('版本 27.0.0-beta.1+ci.2');
	});
});

describe('ProgressBar', () => {
	it('keeps dial values semantic and gives unknown readings no ring', () => {
		const { container, rerender } = render(<ProgressBar type="dashboard" percent={42} label="进度" />);
		expect(container.querySelector('[data-radial="dashboard"] [role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('42');
		rerender(<ProgressBar type="circle" label="进度" />);
		expect(container.querySelector('[data-radial]')).toBeNull();
		expect(container.querySelector('progress')?.hasAttribute('value')).toBe(false);
	});

	it('clamps percent and exposes an accessible label with the library track classes', () => {
		const { container } = render(<ProgressBar percent={135} label="更新进度" status="active" />);
		expect(container.querySelector('.manager-progress-bar .ant-progress')).not.toBeNull();
		expect(container.querySelector('.ant-progress-track')?.getAttribute('style')).toContain('100%');
		expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('100');
	});
});

describe('shared immersive and compact controls', () => {
	it('uses one controlled heading, preserves its focus target and removes closed content', () => {
		function Example() {
			const [open, setOpen] = useState(true);
			return <Panel layout="overlay" title="Live" disclosure={{ open, toggle: () => setOpen(!open), label: 'Details' }}>
				<EventList title="Events" empty="Idle" items={[{ key: 'one', at: '2026-01-01T00:00:00Z', time: '08:00', message: 'Connected' }]} />
			</Panel>;
		}
		render(<Example />);
		const trigger = screen.getByRole('button', { name: 'Details' });
		expect(within(screen.getByRole('region', { name: 'Live' })).getByText('Connected')).toBeTruthy();
		trigger.focus();
		fireEvent.click(trigger);
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		expect(document.activeElement).toBe(trigger);
		expect(screen.queryByText('Connected')).toBeNull();
		fireEvent.click(trigger);
		expect(screen.getByText('Connected')).toBeTruthy();
	});

	it('does not report unknown progress as zero', () => {
		const { rerender } = render(<ProgressBar label="Processing" />);
		expect(screen.getByRole('progressbar').hasAttribute('value')).toBe(false);
		rerender(<ProgressBar percent={0} label="Processing" />);
		expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
	});
});

it('sorts the complete local data before paging and clamps a shorter result', () => {
  const rows = [{ value: 10 }, { value: 1 }, { value: 4 }];
  const table = (data: typeof rows) => <DriverTable rows={data} pageSize={1} label="Measurements"
    rowKey={row => row.value} empty="Empty" columns={[{ key: 'reading', title: 'Reading',
      dataIndex: 'value', render: (_, row, index) => row.value + '/' + index }]} />;
  const { container, rerender } = render(table(rows));
  const cell = () => container.querySelector('tbody td')?.textContent;
  expect(cell()).toBe('10/0');
  fireEvent.click(screen.getByText('2'));
  expect(cell()).toBe('1/1');
  fireEvent.click(screen.getByRole('button', { name: 'Reading' }));
  expect(cell()).toBe('1/1');
  fireEvent.click(screen.getByText('3'));
  expect(cell()).toBe('10/0');
  rerender(table(rows.slice(1)));
  expect(cell()).toBe('4/1');
});
it('keeps facts paired and the source log intact in a full row', () => {
	const { container } = render(<>
		<DeviceFacts items={[["主机", "控制站"], ["读数", 0]]} />
		<LogDetails fields={[["序号", 0], ["任务", undefined]]} original={"第一行\n第二行"} />
	</>);
	expect(container.querySelectorAll("dl.ui-facts > div > dt + dd")).toHaveLength(4);
	expect(container.querySelector(".ui-full dd")?.textContent).toBe("第一行\n第二行");
});
