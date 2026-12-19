// robot-platform libraries/ui-sdk/src/TableText.tsx. DataTable owns the table and ref.
import { Tooltip, type TableColumnsType } from 'antd';
import {
	cloneElement,
	Fragment,
	isValidElement,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode
} from 'react';
import './table-text.css';

// 共用一个尺寸观察器。内容变更时重新观测，即使列宽没变也会重新判定。
const onResize = new WeakMap<Element, () => void>();
let observer: ResizeObserver | undefined;

/** 单元格只省略显示文字，复制和辅助技术仍能读到原文。 */
export function TableText({
	children,
	className
}: {
	children: string | number;
	className?: string;
}) {
	const label = useRef<HTMLSpanElement>(null);
	const [clipped, setClipped] = useState(false);
	useLayoutEffect(() => {
		const node = label.current;
		if (!node) return;
		observer ??= new ResizeObserver((entries) => {
			for (const entry of entries) onResize.get(entry.target)?.();
		});
		onResize.set(node, () => setClipped(node.scrollWidth > node.clientWidth));
		observer.observe(node);
		return () => {
			observer?.unobserve(node);
			onResize.delete(node);
		};
	}, [children, clipped]);

	const text = (
		<span
			ref={label}
			className={className ? 'table-text ' + className : 'table-text'}
			data-overflow-skip=""
			tabIndex={clipped ? 0 : undefined}
		>
			{children}
		</span>
	);
	return clipped ? (
		<Tooltip
			placement="topLeft"
			trigger={['hover', 'focus']}
			title={
				<span className="table-text-full" aria-hidden="true">
					{children}
				</span>
			}
		>
			{text}
		</Tooltip>
	) : (
		text
	);
}

// 只取渲染后的文字。带交互、图标或多行结构的单元格由各列指定可省略的部分。
export function tableCellText(value: ReactNode) {
	if (typeof value === 'string' && value && value !== '—') return <TableText>{value}</TableText>;
	if (
		isValidElement<{ children?: ReactNode; onClick?: unknown; tabIndex?: number }>(value) &&
		!value.props.onClick &&
		value.props.tabIndex === undefined &&
		(value.type === Fragment ||
			value.type === 'strong' ||
			value.type === 'code' ||
			value.type === 'span' ||
			value.type === 'time') &&
		typeof value.props.children === 'string'
	) {
		return cloneElement(value, undefined, <TableText>{value.props.children}</TableText>);
	}
	return value;
}

export function textColumns<Row extends object>(
	columns: TableColumnsType<Row>
): TableColumnsType<Row> {
	return columns.map((column) => {
		if ('children' in column && column.children)
			return { ...column, children: textColumns(column.children) };
		const { render, ellipsis } = column;
		if (ellipsis === false) return column;
		return {
			...column,
			// 自定义列可能同时包含按钮和状态，省略范围限于其中的文本。
			ellipsis: !render || ellipsis ? { showTitle: false } : undefined,
			render: (value, row, index) => tableCellText(render ? render(value, row, index) : value)
		};
	});
}
