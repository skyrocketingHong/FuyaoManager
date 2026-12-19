// Menu sizing from robot-platform libraries/ui/PlatformTheme.tsx.
import type { ConfigProviderProps } from 'antd';
import { fontFamily } from './appearance';

let measure: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

function textWidth(label: string) {
	const cached = widths.get(label);
	if (cached !== undefined) return cached;
	if (measure === undefined && typeof document !== 'undefined') {
		measure = document.createElement('canvas').getContext('2d');
		if (measure) measure.font = '14px ' + fontFamily;
	}
	if (!measure) return Array.from(label).length * 14;
	const width = measure.measureText(label).width;
	if (widths.size >= 1024) widths.clear();
	widths.set(label, width);
	return width;
}

// 只量选项的文字。触发器由布局定宽，菜单另留两侧内边距和多选勾号。
export const selectConfig: ConfigProviderProps['select'] = {
	classNames: { root: 'platform-select', popup: { root: 'platform-select-popup' } },
	styles: ({ props }) => {
		if (!props.options?.length || typeof props.popupMatchSelectWidth === 'number') return {};
		let shortest = Infinity,
			longest = 0;
		const visit = (options: NonNullable<typeof props.options>) => {
			for (const option of options) {
				if (Array.isArray(option.options)) {
					visit(option.options);
					continue;
				}
				const text = option.label ?? option.value;
				if (typeof text !== 'string' && typeof text !== 'number') continue;
				const width = textWidth(String(text));
				if (!width) continue;
				shortest = Math.min(shortest, width);
				longest = Math.max(longest, width);
			}
		};
		visit(props.options);
		if (!longest) return {};
		const padding = props.mode ? 56 : 32;
		return {
			popup: {
				root: {
					'--select-longest': Math.ceil(longest) + padding + 'px',
					'--select-average': Math.ceil((shortest + longest) / 2) + padding + 'px',
					maxWidth: 'calc(100dvw - 24px)'
				}
			}
		};
	}
};
