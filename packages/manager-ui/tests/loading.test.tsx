import { DeviceAvatar } from '../src/components/DeviceAvatar';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CardLoading, LoadingState, PageLoading, DataTable, DriverTable, Panel } from '../src/index';

afterEach(cleanup);

it('keeps the original spinner, then exposes one named status and decorative placeholders', () => {
  const view = render(<PageLoading />);
  expect(view.container.querySelector('.ant-spin')).toBeTruthy();
  view.rerender(<CardLoading label="正在读取" skeleton={[['avatar', 'text'], ['short']]} motion="still" />);
  expect(view.getByRole('status').textContent).toBe('正在读取');
  expect(view.container.querySelectorAll('[data-motion="still"][aria-hidden="true"] .loading-shape')).toHaveLength(3);
  view.rerender(<LoadingState skeleton="table" columns={Number.POSITIVE_INFINITY} />);
  expect(view.container.querySelectorAll('.loading-shape')).toHaveLength(6);
});

it('keeps panel controls available while pending and removes skeletons on failure, retry and completion', () => {
  const panel = (loading: boolean, failed = false) => <Panel title="记录" variant="form" actions={<button>停止</button>} loading={loading}>
    {failed ? <button>重试</button> : <input aria-label="名称" />}
  </Panel>;
  const view = render(panel(true));
  const stop = view.getByRole('button', { name: '停止' });
  expect(view.queryByRole('textbox')).toBeNull();
  view.rerender(panel(false, true));
  expect(view.queryByRole('status')).toBeNull();
  expect(view.getByText('重试')).toBeTruthy();
  view.rerender(panel(true));
  expect(view.container.querySelector('[data-layout="form"]')).toBeTruthy();
  view.rerender(panel(false));
  expect(view.getByRole('button', { name: '停止' })).toBe(stop);
  expect(view.getByRole('textbox')).toBeTruthy();
  expect(view.queryByRole('status')).toBeNull();
});

it('does not manufacture table records or invoke their renderers on the initial request', () => {
  const draw = vi.fn((value: unknown) => String(value));
  const columns = [{ key: 'name', title: '名称', dataIndex: 'name' as const, render: draw }];
  const view = render(<DataTable columns={columns} rowKey="name" dataSource={[]} loading />);
  expect(view.container.querySelector('[data-layout="table"]')).toBeTruthy();
  view.rerender(<DataTable columns={columns} rowKey="name" dataSource={[]} locale={{ emptyText: <PageLoading /> }} />);
  expect(view.container.querySelectorAll('.loading-shape')).toHaveLength(2);
  view.rerender(<DriverTable label="记录" columns={columns} rows={[]} rowKey={row => row.name} loading empty="空" />);
  expect(view.queryByText('空')).toBeNull();
  expect(draw).not.toHaveBeenCalled();
  view.rerender(<DataTable columns={columns} rowKey="name" dataSource={[{ name: '样本' }]} loading />);
  expect(view.getByText('样本')).toBeTruthy();
  expect(view.container.querySelector('.loading-skeleton')).toBeNull();
  view.rerender(<DataTable columns={columns} rowKey="name" dataSource={[]} locale={{ emptyText: '空' }} />);
  expect(view.getByText('空')).toBeTruthy();
});

it('ties an avatar placeholder to one image and keeps its fallback on failure', () => {
  const avatar = (imageUrl: string) => <DeviceAvatar model="设备" imageUrl={imageUrl} fallback="默认" />;
  const view = render(avatar('a'));
  fireEvent.load(view.getByRole('img'));
  expect(view.container.querySelector('.loading-skeleton')).toBeNull();
  view.rerender(avatar('b'));
  expect(view.container.querySelector('.loading-skeleton')).toBeTruthy();
  fireEvent.error(view.getByRole('img'));
  expect(view.getByText('默认')).toBeTruthy();
  expect(view.container.querySelector('.loading-skeleton')).toBeNull();
});
