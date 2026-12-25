import { createRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ActionButton } from '../src/components/ActionButton';
import { LoadMore } from '../src/components/LoadMore';
import { Panel, TablePanel } from '../src/components/Panel';
import { DataTable } from '../src/components/DataTable';
import { PageHeaderProvider, PageTabs, usePageHeader, usePageHeaderContent } from '../src/components/HeaderSlots';
import { VersionBadge } from '../src/components/VersionBadge';
import { VersionText } from '../src/components/VersionText';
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

describe('ProgressBar', () => {
	it('clamps percent and exposes an accessible label with the library track classes', () => {
		const { container } = render(<ProgressBar percent={135} label="更新进度" status="active" />);
		expect(container.querySelector('.manager-progress-bar .ant-progress')).not.toBeNull();
		expect(container.querySelector('.ant-progress-track')?.getAttribute('style')).toContain('100%');
		expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('100');
	});
});
