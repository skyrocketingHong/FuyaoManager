# 平台图表

从 `fuyao-web-ui/charts/PlatformChart` 引入 `PlatformChart` 和 `ChartSeries`。组件基于 Ant Design Charts 的 `@ant-design/plots`，随使用它的页面构建。图表只读取传入的序列，填满父容器，父容器需提供高度。

页面负责获取数据、核对权限和来源、处理加载与错误，并将数据库查询结果、后端推送或其他组件的状态转换成序列。不要向图表传入数据库连接、会话凭据或控制命令。

```tsx
import { PlatformChart, type ChartSeries } from "fuyao-web-ui/charts/PlatformChart";

export function Temperature({ rows }: { rows: { time: string; value: number | null }[] }) {
  const series: ChartSeries[] = [{
    id: "ambient",
    title: "环境温度",
    unit: "°C",
    points: rows.map(row => ({ at: row.time, value: row.value })),
  }];
  return <div style={{ height: 320 }}>
    <PlatformChart label="环境温度趋势" series={series} />
  </div>;
}
```

- `type` 支持折线 `line`、面积 `area` 和柱形 `column`。横轴 `xAxis` 默认使用时间，也可指定 `number` 或 `category`。分类柱形图将类别名放在 `at` 中。
- 每条序列使用稳定且唯一的 `id`。按显示顺序传入不可变的点数组。时间使用带时区的 ISO 字符串或 Unix 毫秒。缺测传 `null`，也可在恢复采样的首个点设置 `segmentStart`。原始精度用 `raw` 保留。折线图可用 `connectGaps` 在同一序列的相邻断点之间绘制灰色虚线，虚线不生成读数和提示项。
- 混合单位可显式启用 `relative`，每条序列按各自的最小值和最大值换算到 0 至 100%，恒定值居中。分桶数据可提供原始 `min` 和 `max`。提示仍显示原值和单位。
- `range` 由调用方控制。滚轮和加减键触发 `onZoom(delta, position)`，位置为横向比例，负增量表示放大。双击或按 0 触发 `onReset`。`zoomRange` 用于计算新范围，页面决定是否重新查询。图例选择通过更新传入序列实现。
