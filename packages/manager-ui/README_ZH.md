[English](./README.md) | **简体中文**

# manager-ui

维护在 FuyaoManager 仓内 `packages/manager-ui` 的独立 React 19 + Ant Design 6 UI 组件包。包含从机器人平台 `libraries/ui` 与 FuyaoManager 共享 UI 组件汇总的通用控件、面板与列表框、表格、状态指示、表单与对话框辅助、顶栏插槽与页签、锚定抽屉与菜单、排序手柄、主题工具、动效原语和样式。

包本身不需要平台会话、设备桥或账号上下文。宿主提供主题变量、Ant Design `ConfigProvider` / `App` 和本地化文案。源码在本目录维护。外部项目使用 [GitHub Releases](https://github.com/skyrocketingHong/FuyaoManager/releases) 分发的 npm 归档。

## 悬浮滚动条

在调用 `observeScrollFade(root)` 前引入 `manager-ui/styles/scroll-fade.css`，在根元素上声明 `--ui-scrollbars: overlay`。原生容器继续负责滚动。悬浮条按浏览器实测结果常显或自动淡出。用 `data-scroll-native` 排除已有专用控件的区域。列表末端给交互留出 16px 空间，避免滑块覆盖按钮。

给分组起点设置 `data-scroll-group`，拖动时显示分组名。用 `data-scroll-landmark` 和 `data-scroll-preview` 声明刻度标题与首行。可选的 `data-scroll-section` 只标记同名章节的首次出现。标记只接受可公开展示的文本。卸载时调用观察函数返回的清理函数。

## 管理界面皮肤

通过 `manager-ui/forms` 的 `SkinPicker` 选择商务、科技或液态玻璃。将 `platformThemeVariables(mode, accent, skin, contentTint, effects)` 的结果传给 `PlatformTheme`。商务（`standard`）支持浅色和深色。科技（`navy-tech`）固定深色，宿主锁定深浅模式并单独记住商务偏好。控件主题 `controlTheme` 和局部预览使用同一组变量。主题组件设置根节点的 `.dark` 类、明暗模式及 `data-ui-skin`。隔离文档用 `moduleThemeVariables` 校验完整快照，在本地应用解析后的皮肤。主题通道仅接收内置标识、六位十六进制颜色、受限动效与材质参数。偏好及权限由宿主管理。

液态玻璃（`liquid-glass`）支持跟随系统、浅色和深色。按需选择通透、轻盈、磨砂、厚玻璃、鲜明预设。切换预设保留着色、背景和动效。可单独编辑两套明暗材质，比较日夜或当前与修改后的效果。确认应用才更新材质。品牌和大屏编辑器中的应用先更新所在表单，仍需保存表单。

液态玻璃按操作范围分层。侧栏和顶栏各用一整块玻璃，组内按钮共用底面。正文、读数和图表靠对齐、字重和间距分组，吸顶标题保留不透明底色。可独立移动的工作台卡片和弹窗保留边缘高光。拖动滑块时，数值和轨道跟随输入，只有滑块外观拉伸回弹。系统要求提高对比度或减少透明度时使用实色。设计参考 [Douasa 的液态玻璃文章](https://x.com/i/article/2136811064540925952)。

折射使用 Glasswork 的边缘位移。Chromium 优先使用 SVG，其他浏览器可在受控的程序背景上使用 WebGL。缺少能力时使用基础玻璃或实色。全屏背景由外壳绘制一次。卡片与设备页不读取父窗口画面，视频、地图和测量图形不参与背景采样。静态、轻量、标准、增强分别控制环境运动、折射与指针光效。减少透明度、强制配色和控制暂停优先。

从 `manager-ui/forms` 引入 `GlassSettings`。把 `normalizeGlass(saved)` 的结果作为 `value`，传入 `mode`、`accent`、`effects` 和 `onApply`。写入失败时让回调抛出异常或返回拒绝的 Promise。宿主通过 `label` 提供翻译。将已保存的 `GlassProfile` 作为 `platformThemeVariables` 第六个参数。引入 `manager-ui/styles/surface-geometry.css`。由宿主保持每份文档一个主题，在局部预览中使用 `SkinScope`。来源及版权见 [NOTICE](NOTICE.md)。

给 `SkinPicker` 传入 `accent` 和 `onAccentChange`，可选冰蓝、青绿、深海蓝、翡翠绿、极光青、星紫、琥珀金、银灰或自定义色。科技配色与商务强调色分开保存。顶栏引入 `manager-ui/operationbar` 的 `ThemeRail`。控制期间外壳设置 `data-signals-paused`。减少动态时保留静态线条。商务色板在 `src/theme/skins/standard/`。科技的色板、控件、图表、顶栏线条、表面与动效在 `src/theme/skins/navy-tech/`。第三方代码出处见[许可说明](NOTICE.md)。

宿主在外壳中挂载一次 `manager-ui/theme` 的 `TechnologyBackdrop`。登录页由 `LoginSurface` 挂载，卡片和驱动只消费主题变量。`effects` 可选 `static`、`light`、`standard`（默认）或 `enhanced`。登录前只保留无值输入框外观，登录成功后的实时折射不依赖快照。 `ProgressBar` 的 `type` 支持 `line`、`circle` 和 `dashboard`。未知进度沿用不定进度条。

在操作栏上方单独放置 `manager-ui/operationbar` 的 `<PlatformMasthead title={name} />`。展示屏使用 `variant="display"`。标题以所在容器为基准居中，侧翼优先缩短。可用 `--platform-title-height` 设置最小行高，宿主将实测的标题和操作栏总高度写入 `--topbar-region-height`，为正文和胶囊详情留出空间。

传入可选的 `start`、`end` 和双行文字 `caption={[date, lunar]}` 后，标题两侧等宽。两端通过 `--masthead-content-height` 取得与标题一致的内容高度。容器宽度不超过 900px 时起始端应使用紧凑图标，800px 时隐藏双行文字，560px 时收起末端。

操作栏的 `StatusCapsule` 和 `StatusPopover` 共享圆端轮廓和面板接缝。组合胶囊内联按钮、选择器、滑条及活动文字分别使用 `ui-capsule-action`、`ui-capsule-choice`、`ui-capsule-range` 和 `ui-capsule-live`。静态保留进度弧线，轻量保留短反馈，标准增加追光和扫光，增强增加端部呼吸。右上角暂停只控制季节、节日和节气装饰。

## 统一控件

业务页面从包根或 `manager-ui/components/Controls` 按名称导入基础控件。表单、选择、页签、弹窗等保留 Ant Design 的类型、静态成员和焦点行为，主题由 `PlatformTheme` 或隔离文档使用的 `controlTheme` 配置。操作按钮 `Button` 使用 `ActionButton`；`PressTarget` 用于拖动把手、日历单元格等需要原生按钮语义的交互，`NativeField` 仅用于文件或日期输入。

使用 `Panel layout="overlay"` 在地图或视频上放置浮层。`disclosure` 的 `open`、`toggle` 和 `label` 由调用方提供，`tags`、`actions` 分别放置状态和操作。紧凑事件使用 `EventList`，调用方提供已授权、按时间排列的展示值。`ProgressBar` 的 `percent` 取 0 至 100，未知时省略，不能用零代替。通过 `ui-immersive`、`ui-overlay-tools` 和 `ui-readings` 使用沉浸式颜色、工具区和读数网格。

控件组样式提供测量滑条、月历、分类与详情行、内联操作和透明点击区等局部变体。图像上的大触控按钮使用悬浮面板样式。静态登录主题在同步时嵌入 `styles/login-controls.css` 的公共片段，恢复入口和隔离归档都能离线使用。

`DriverTable` 接收完整本地列表时可设置 `pageSize`，排序后再分页。服务端分页只传入本页数据，禁用本地排序，另用受控 `Pagination`。

## 安装

从 `manager-ui-vY.M.P` 版本下载同一发布中的 `manager-ui-Y.M.P.tgz` 和 `SHA256SUMS`，在两份文件所在目录校验。将命令中的 `Y.M.P` 换成所选版本号。只有校验通过后才安装。

```bash
shasum -a 256 -c SHA256SUMS && npm install ./manager-ui-Y.M.P.tgz
```

必需 peer 依赖：`react` `^19.0.0`、`react-dom` `^19.0.0`、`antd` `^6.0.0`。可选 peer 依赖：`fuyao-decorations`（仅 `CalendarIntervalEditor` 需要）与 `@ant-design/plots`（仅 `./charts` 或 `charts/PlatformChart` 需要）。包自带运行依赖：`clsx`、`lucide-react`、`tyme4ts`、`@js-temporal/polyfill`。

## 用法

组件会自动引入自身样式（`../styles/*.css`），按组件或子路径导入即可带上对应 CSS；也可引入聚合样式 `manager-ui/styles.css`（其中令牌默认值使用低优先级 `:where(:root)`，宿主主题变量始终优先）。暗色模式给根节点设 `.dark`（或按宿主主题类名）并配合 Ant Design `theme.darkAlgorithm`。

```tsx
import { ActionButton, Panel, StatusTag } from "manager-ui";

export function Example() {
  return (
    <Panel title="设备状态" tags={<StatusTag tone="success">在线</StatusTag>}>
      <ActionButton onClick={() => window.print()}>打印</ActionButton>
    </Panel>
  );
}
```

通用组件文案通过 props 传入（如 `LoadingState` 的 `label`、`LoadMore` 的 `labels`、`ReorderHandle` 的 `labels`、`VersionBadge` 的 `tableTitle` 与 `popoverLabel`），包内中文默认值只作未传参兜底；宿主用自己的词典传入中英文文案。

### 数据加载

首次请求尚未返回时可用 `<LoadingState variant="section" skeleton="table" columns={4} />`。已知标签和可用操作留在占位区外。刷新时保留可用记录，空结果、失败和重试分别显示。不传 `skeleton` 时沿用原加载指示。

`PageLoading` 和 `CardLoading` 支持相同布局。可选 `facts`、`form`、`cards`、`table`、单个 `LoadingShape`，也可按行组合，例如 `skeleton={[["avatar", "text"], ["short"]]}`。动效默认 `shimmer`，另可选 `pulse`、`wave` 和 `still`。系统减少动态或静态主题会关闭动效。用 `label` 传入本地化的加载提示，供读屏软件播报。

### 数字动效

从 `manager-ui/motion` 或 `manager-ui` 导入 `AnimatedNumber`、`AnimatedNumberProps` 和 `NumberEffect`。组件自动引入样式，沿用所在位置的字体与颜色。保持组件挂载，更新数值型 `value` 即可。传入已有的 `Intl.NumberFormat` 实例，或传 `locale` 和 `format` 格式选项。

```tsx
import { AnimatedNumber } from "manager-ui/motion";

const price = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });

export function Balance({ amount }: { amount: number }) {
  return <AnimatedNumber value={amount} format={price} effect="odometer" />;
}
```

| `effect` | 适用场景 | 调用说明 |
| --- | --- | --- |
| `odometer`（默认） | 余额、实时总额 | 仅滚动变化的数位，增加向上，减少向下。 |
| `count-up` | 报表、统计卡片 | 首次从零开始，后续从当前值过渡。可用 `onValueFrame` 同步柱形或圆环。 |
| `slide` | 数量和联动总价 | 同步更新两处 `value`。可用 CSS 变量 `--number-slide-height` 指定控件内高。 |
| `pop` | 点赞、投票 | 传入装饰性 `icon`，本次由用户点击触发时设置 `popIcon`，远端更新时只放大数字。 |
| `blur-morph` | 缩写、单位切换 | 例如传 `locale="zh-CN" format={{ notation: "compact" }}`，跨万时柔化切换。 |
| `flip` | 时钟、倒计时 | 宿主每秒更新一次。分、秒分别传 `format={{ minimumIntegerDigits: 2 }}`，中间保留冒号。 |
| `none` | 高频读数、密集列表 | 直接显示等宽数字，不启动动画。 |

显示时钟时，给时、分、秒三组数字分别设置 `effect="flip" className="manager-clock" aria-live="off"`。翻牌使用当前皮肤和明暗模式的配色，每次翻动用时 320 毫秒。其他翻牌计数器保持原有样式和 560 毫秒时长。

除 `count-up` 外，首次显示保持静止。减少动态、强制配色、标签页隐藏或组件离开视口时直接显示目标值。可复制文本和读屏内容始终是格式化后的目标值。动画默认使用 `aria-live="polite"`，倒计时可设为 `"off"`，由宿主播报关键节点。`none` 默认关闭播报。

### 入口

- 根 `"."` 与分类入口 `"/buttons"`、`"/cards"`、`"/tables"`、`"/indicators"`、`"/forms"`、`"/operationbar"`（`StatusPopover`、`StatusCapsule`、`OperationBarItems`、`useToolbarScroll`、`useStatusCapsuleDensity`）、`"/theme"`（`PlatformTheme`、`selectConfig`、`platformThemeVariables`）与 `"/motion"`（`observeEntrances`、`surfaceMotion`、动效令牌与滚动渐隐函数）（对应 `src/entries/`）。
- `"/styles.css"`：库基础样式、平台表面、控件、状态、面板、表单、反馈与滚动渐隐聚合样式。`PlatformTheme` 自动挂载库进退场与表面动效引擎，并支持 `locale`、`modal`、`reducedMotion`、`extraVariables` 参数。
- 与源码目录一一对应的深路径：`"./components/*"`、`"./layout/*"`、`"./motion/*"`、`"./operationbar/*"`、`"./theme/*"`、`"./charts/*"`、`"./core/*"`、`"./styles/*"`。
- 独立 CSS 深路径：`"./motion/*.css"`、`"./operationbar/*.css"`、`"./charts/*.css"`、`"./styles/*"`。

宿主默认注入：`UiDefaultsProvider` / `setUiDefaultsFallback` 在根部或回退工厂一次提供词典文案、图标、AI 错误格式化与表格动效/分隔默认；`CalendarI18nProvider` / `setCalendarI18nFallback` 提供多语言日历标签。另公开 `ProgressBar`（机器人平台更新进度轨道样式）、`AiAction`、`ContentStatistics`、`ErrorBoundary` 系列视图；`StatusPopover` 支持 `placement="topLeft"` 供页脚/侧栏底部胶囊向上展开。

组件可选 props（默认值保持机器人平台原行为不变）：

- `Panel` / `TablePanel`：`layout="classic"` 使用普通描边卡片与吸顶标题列表结构，测量并写入 `--panel-heading-block`；`contentRef` 暴露列表框节点；`loadingLabel` 本地化加载文案。
- `DataTable`：`textWrap={false}` 使用单行省略加提示的 `TableText`（默认多行换行）；支持 `loadMore`、`tableRef`、`scrollLabel`、`scrollFade` 与可选 `rowMotion`（配合 `TableMotionScopeContext` 在账号切换时丢弃旧快照）。
- `DataTable`、`TextTable` 和轻量 `DriverTable` 共用表格样式。设置 `dataIndex` 的列默认支持升序、降序和恢复原序。操作列用 `sorter: false` 关闭排序，派生列用 `sorter: (a, b) => a.value - b.value` 指定比较函数。`DataTable` 和 `TextTable` 的服务端分批模式使用 `manualSorting`，只在可查询的列设置 `sorter: true`，由宿主在 `onChange` 中请求排序后的数据。
- `manager-ui/cards` 导出 `ProgressiveBlur`。用 `edge="top"` 或 `edge="bottom"` 设置方向，宿主通过 `className` 指定覆盖范围和 `--progressive-blur-color`、`--progressive-blur-tint`、`--progressive-blur-opacity`。滚动到边界时将相应覆盖层的透明度设为 0。在 `.sidebar-panel` 内，将上下两个覆盖层放在 `.sidebar-scroll` 内的滚动容器之后。组件根据容器的 `data-scroll-fade-top` 和 `data-scroll-fade-bottom` 分别显示两端的渐进模糊，统一 `.sidebar-actions` 与 `.sidebar-foot` 的分隔线。侧栏背景模糊由宿主独立控制。
- 从 `manager-ui/motion` 导入 `useDecorationMotion({ available, paused })`，并引入 `manager-ui/motion/decoration.css`。前后景容器共用 `stageProps`，前景绑定 `stageRef`。转发输入前检查 `isPaused()`，渲染器使用 `effectsPaused`。手动暂停时先淡出，页面不可用时立即停用。引入 `manager-ui/styles/decoration-surfaces.css` 可让背景透过普通卡片和表格，保留文字、固定列、弹层和专用面板的原样式。
- 登录页引入 `manager-ui/motion/login.css`，调用 `LoginSurface`、`LoginTitle`、`LoginMotionToggle`、`LoginCarousel` 和 `LoginSubmitStatus`。极光、整段文字、轮播、错误反馈和波纹由包统一实现。宿主用 `createLoginTransition(createLoginWaveEngine(waves), sourceSelector, destinationSelector)` 接入已有的 `distortion-waves` 0.1.0。通行密钥调用 `useLoginWave`，同步准备后仅在成功时调用返回的播放函数。常驻宿主使用 `useLoginTransition` 和 `useLoginButton`，发起认证时同时调用 `prepare`。认证成功后，等待 `prepare` 返回再切换画面。认证失败时，将返回值交给 `discard`。宿主处理认证并以 `data-wave-private` 标记私密区域。目标页面只作实时合成。独立静态页可调用 `mountAurora`。
- `ActionButton`：`blockMode="aria"` 让受阻按钮保持可聚焦、`aria-disabled` 并拦截点击（默认 `"disable"` 为原生 `disabled` 加外层可聚焦说明）；`onTrigger` 在允许点击的 `onClick` 前触发。
- 提取组件：`LoadMore`、`HeaderSlots`（`PageHeaderProvider`、`usePageHeader`、`usePageHeaderContent`、`PageTabs`、`ViewSwitchLabel`）、`VersionPopover`、`VersionBadge`、`useReorder` / `ReorderHandle` / `ReorderFeedback`、`AnchoredDrawer` / `drawerButtonOrigin`、`AnchoredMenu`、`useAnchoredPickerMotion`。

## 开发、测试与打包

要求 Node `>=22.13.0`。

```bash
npm install
npm run build   # tsc 输出 dist/，补全 .js 相对导入并拷贝 CSS
npm test        # 先构建再运行 vitest（含 jsdom 组件测试与自包含边界测试）
npm run pack    # 干净构建并生成 dist/manager-ui-<版本>.tgz
```

`devDependencies` 中 `fuyao-decorations` 指向 FuyaoManager 仓内相对路径 `../../frontend/vendor/fuyao-decorations-27.3.0.tgz`。若把本目录单独搬到独立 GitHub 仓库，请先将该 devDependency 改为本地 `FuyaoDecorations` 发行包路径（或已发布包版本）再执行 `npm install`。运行期使用历法组件的消费方应在自己的 `vendor/` 提供 `fuyao-decorations` tgz。

## 宿主仓库消费方式

共享包在 `manager-ui/package.json` 中单独记录正式构建号。次版本号决定字母（0 对应 A，25 对应 Z，26 对应 AA）。补丁版递增序号，新次版本从 1 开始，换年时再递增代数。首个带构建号的版本为 `27.2.6 (1C1)`，历史归档保持原样。

1. 在 FuyaoManager 根目录运行 `npm run frontend:install`。管理台安装由当前检出构建的 `file:../packages/manager-ui/dist/manager-ui-<版本>.tgz`，无需等待远程发布。归档不提交到 Git。
2. 修改共享组件后，运行 `npm run ui:sync -- --bump` 同步包版本、前端依赖和公网极光脚本，再运行 `npm run frontend:install`。CI 为新版本发布通过管理台验证的同一份归档及 SHA-256 清单。已发布版本不可覆盖。
3. 机器人平台保留离线安装。待该版本发布后，单独运行 `npm run ui:sync -- --platform <检出>` 下载并校验 Release 资产，写入目标 `vendor/` 并更新前端依赖。在目标仓库重新安装依赖。保留 `libraries/ui` 转发层。

## 来源与许可证

来源说明与第三方许可证见 [NOTICE.md](./NOTICE.md) 和 [licenses/](./licenses/)。包清单保留 `"license": "UNLICENSED"`、`"private": true`，防止误发到 npm registry。宿主图标集（Kubai、Simple Icons）与宿主专属外壳组件不包含在本包内。

## 局部皮肤与控件边界

从 `manager-ui/theme` 引入 `PlatformTheme`、`SkinScope`、`platformThemeVariables` 和 `skinDefinition`。每个文档由一个 PlatformTheme 管理。并排预览或独立展示使用 `<SkinScope mode="light" variables={platformThemeVariables("light", accent, skin, null, effects)}>…</SkinScope>`。局部弹层跟随触发器，作用域不写入个人偏好。设置页根据待编辑皮肤的 fixedMode、accents 和 effects 展示选项。

控件保留原有交互、键盘、焦点与回执语义。颜色和动效由共享包按最近的皮肤作用域提供。新增控件同步登记到 `theme/families.ts` 并补充组件展示。运行 `npm run ui:test` 检查导出和嵌套。另行人工核对弹层、窄屏、对比度、减少动态和强制配色。
短属性使用 `DeviceFacts` 或 `dl.ui-facts`，每项用一个 `div` 包含 `dt` 和 `dd`。组宽达到 22rem 和 36rem 时分别排两列和三列，`ui-pairs` 最多两列，`ui-full` 独占一行。表单用 `ui-fields`，无框区块用 `ui-sections`，等高面板用 `ui-equal-card`。页脚和行操作用 `ui-footer` 和 `ui-row-actions`，页脚起始项用 `ui-leading`。数值列在列定义传 `className="ui-number"`。

翻牌时钟跟随当前皮肤。可见的翻牌和滚轮读数复用数位节点与文档动画时间线，离开视口时直接显示最终值。图表更新保留缺测断点，跳过未变化的序列。
