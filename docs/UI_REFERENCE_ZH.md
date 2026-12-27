[English](./UI_REFERENCE.md) | **简体中文**

# 管理台界面规范与复用来源

跨项目的通用设计规则见[管理系统界面设计与交互指南](./ADMIN_UI_GUIDE_ZH.md)。本参考记录 FuyaoManager 的实现、来源与适配差异。

已确认的布局、设计令牌、组件用法、交互、可访问性或浏览器兼容变更可跨项目使用时，在同一变更中直接修订或新增指南的中英文对应条款，同步章节、要求、示例与链接。FuyaoManager 的实现决策与例外记录在本参考中。

侧栏沿用同一棵导航树。桌面展开宽 208px，图标栏宽 52px，图标槽宽 24px，中心距起始边 26px。浏览器保存桌面选择，旧隐藏档映射为图标栏。导航行高 40px，粗指针下为 44px。站点标识使用地球，站点总览使用仪表盘。分组标题固定高 36px，四至六字按 2+2、2+3、3+3 分行。账号固定在页脚。菜单独立滚动。上下分隔线等长，两侧各留 8px。哪一端还有隐藏内容，就在该端用 4px 和 1.5px 两层模糊逐渐过渡到清晰内容。装饰背景在常驻侧栏下方单独模糊 6px，临时展开的侧栏保持实色。桌面悬停预览默认关闭。低于 992px 时保留图标栏，顶栏按钮在正文上方临时展开侧栏。按 Esc、点击外部或导航后收起，恢复宽屏时沿用桌面偏好。

顶栏高 44px，粗指针下为 56px。切换按钮固定在最左端，版本胶囊位于侧栏头像下方（账号按钮之下），顶栏右端只保留装饰控制等固定槽位；作用域、页签、筛选和操作在窄屏横滚。工作区四边留 12px，底部兼顾安全区。侧栏和页签底板只在同组内移动，桌面 280ms，窄屏 420ms，键盘取四分之三。路径和常规查询页签切换只移动正文，桌面 300ms、窄屏 450ms。文章页签保留局部过渡，文章和站点保留可配对标题。减少动态时不移动正文，选中底板淡入 150ms。

设计令牌由现有 Ant Design 主题和 CSS 变量共同驱动，运动时长分 100、200、300 毫秒三档（`--motion-fast`、`--motion-mid`、`--motion-slow`），版本浮层按触发方式调整时长。标签、普通控件和大型浮层使用 6、12、20px 三档语义圆角。卡片、列表外框和浮层在浏览器支持时使用连续圆角，其他浏览器沿用圆弧。输入与选择控件在 992px 及以上高 34px，更窄时保持 44px。常规卡片用描边与底色分层，表单和档案可在宽容器内按 8:4 或 6:6 分列，窄屏回到自然文档流；表单栅格最多两列，列距 20px。独立列表使用 `TablePanel` 与 `DataTable`。列表内容区统一绘制外框，表格负责列布局、滚动和表头，分隔线位于相邻数据行之间，长值保留完整内容。需要横向滚动的表格提供有名称的键盘可聚焦区域。工作区和表格内容区仅在边缘还有隐藏内容时渐隐，到达末端时平滑撤去渐隐，系统要求减少动态时立即更新，强制高对比模式下取消渐隐。状态标签有成功、警告、危险、信息和中性五种语义，颜色独立于强调色，底色与描边混入所在表面；标签可换行，表格单元格内保持单行。加载状态默认播报“加载中”。编号和版本使用等宽文本，字段名和危险后果保持可见。个人偏好可为内容区选择个人底色：主题底色占 90%，个人颜色混入 10%。

个人偏好按浏览器保存透明度，0% 时边缘着色全透，100% 时起点着色不透明，默认 60%。工作区上下边缘镜像使用 4px 的背景模糊。顶部覆盖层随顶栏高度变化，并在栏底下方 12px 处淡出，与工作区上、下、左、右的 12px 间隔一致。底部覆盖层同样为 12px。哪一侧有内容可滚，该侧就在 200 毫秒内淡入，到达边界时淡出。追加列表数据后重新判定滚动范围，系统要求减少动态时即时切换。着色在各自覆盖层内淡出，模糊遮罩前半段保持完整，后半段淡出。顶栏页内工具横向渐隐沿用同一偏好，并保留最低着色。系统减少透明度和强制配色优先。滑杆参考 iOS 27，渐变与遮罩参考 Skiper UI 41。[iOS 27 Liquid Glass 调节](https://developer.apple.com/videos/play/wwdc2026/102/?id=408) · [Skiper UI 41](https://skiper-ui.com/v1/skiper41)

页面路径标识主页面及站点，页签和可分享的筛选用查询参数。新增子页应经 `PageTabs` 和 `usePageQuery` 更新地址。浏览器前进、后退、刷新及登录跳转均可恢复子页。草稿确认、一次性操作和选中待删除的行保存在页面状态中。页面内的路由切换由 react-router 的导航拦截器保护；退出登录先经 `lib/editing/leaveGuard` 询问活动中的草稿守卫，确认后才清除会话。文章编辑及正文表格沿用原有组件和样式，分类、标签和媒体切换改用 `?tab=`，原地址会重定向。

每个路由槽位由 `PageBoundary` 包裹。页面渲染异常时在工作区内报错并提供重试，侧栏、操作栏和会话保持挂载；位置变化后清除错误状态。

管理台提供 40 种装饰效果、46 条可用预设，初始排班包含 43 条规则。春季（3 至 5 月）展示樱花与桃花，夏季（6 至 8 月）展示夏日荷塘，荷叶随微风摇动，可见青蛙跳跃、蜻蜓与水纹，秋季（9 至 11 月）展示枫叶与桂花。其余三条可分别为飘雪和雪夜松舍选择冬季，为烟花选择晚间（18:00 至 22:00）。展示规则可选择具体节气，二十四节气各有一幅主题插画，固定背景与局部动景分别绘制，仅在浏览器当地日历的节气当天命中。圣诞节当天，两头驯鹿牵引雪橇沿弧线反复飞过雪夜松舍。圣诞老人、金属滑轨及缰绳均在同一幅插画中。装饰月历显示每日的装饰数量，点选日期可查看各效果的当地生效时段。选中今天时，明细标记当前生效的装饰。排班表首行在最底层，同一效果只绘制一次，顶栏可一起暂停或恢复。站内切换页面时装饰延续当前动画进度。进入文章编辑器时装饰暂停并隐藏，离开后继续。

九幅节日插画按可见内容裁边，主体构图保持固定。龙舟后的尾波扩散，港口吊钩升降，冬村烟囱上方的炊烟缓缓散开。烟花采用自行实现的静音 Canvas 渲染，金柳的长尾下垂、双层菊花内外分批绽放，倾斜光环围绕中心亮点展开。粒子亮芯逐渐转为暖色余烬。[烟花动效参考 Firework Simulator](https://github.com/NianBroken/Firework_Simulator)

管理台与机器人平台共用 `manager-ui` 的装饰启停动效和卡片底色。右上角的暂停按钮仅控制季节、节日和节气装饰，装饰的前后景一起淡出再暂停。皮肤动效由外观设置中的动效强度控制。中途继续可从当前透明度恢复。页面转入后台或进入文章编辑器时立即暂停。装饰显示期间，普通卡片和表格底色保留 86% 的不透明度，文字、控件、固定表头和弹层保持清晰。系统要求减少透明度、提高对比度或强制配色时沿用原底色。

雪花沿用机器人平台的六臂随机枝形，按粒径分出远近。小雪花色淡、下落较慢，近景雪花的轮廓更清楚，带柔和投影。中等和较大的雪花交错呈现星芒及微小亮点。每片雪花在下落途中独立侧摆和转动，可在页面空白处拖动。触及雪面后，雪花轻微下沉、缩小并渐隐，落点及周围的积雪按雪花大小增长。积雪形成浅薄、不规则的亮边，表面带细颗粒。强制配色时停用装饰，减少动态时保留静态效果。

`lib/time/temporal.ts` 在应用启动前初始化 `globalThis.Temporal`。管理台与装饰模块优先使用浏览器的原生 Temporal，前端构建同时包含兼容库。日期校验、排序、UTC 时间戳、时区展示和排班均使用 Temporal。Day.js 用于适配 Ant Design 日期选择控件的值。已有日期偏好和自定义格式表达式仍可使用。

API 参考页使用折叠列表，展开的接口可通过 URL 分享。详情按容器宽度布局，窄屏一列，720px 起两列，1200px 起三列。友链树表的分组行跨过其余数据列，子行拖柄在固定首列居中。

个人偏好中的皮肤选择使用 [Manager UI](../packages/manager-ui/README_ZH.md) 的共享选择器。界面皮肤不改变站点主题。在个人偏好（`/appearance`）选择液态玻璃后可编辑明暗材质、折射、光影、动态背景、动效和控件强度。各皮肤的配色和个人玻璃设置保存在当前浏览器。顶栏响应系统的减少动态设置。

## 工作区与间距

网站管理固定在侧栏上方。平台侧栏依次展示内容资源、运行维护、平台管理。进入站点后保留返回网站管理和站点总览，菜单按内容管理、站点管理分组。菜单和路由按平台角色及站点能力共同过滤。无可见项的分组隐藏。

普通信息和表单使用 `Panel flush={false}`。卡头与正文水平内边距、正文底部和面板间距均为 12px，带标题的正文上边距为 8px。表格使用 `TablePanel`，外框内不再叠加普通面板。

## 组件选用与调用

共享 UI 组件的源码统一维护在本仓 [`packages/manager-ui`](../packages/manager-ui/)（npm 包名 `manager-ui`），包含原机器人平台 `libraries/ui` 的全部组件、布局、动效、操作栏、主题与样式，以及原先在 FuyaoManager 本地维护的通用控件。在仓库根执行 `npm run frontend:install`，管理台安装从本次检出构建的版本化归档。修改通用组件只改 `packages/manager-ui/src`，用 `npm run ui:sync -- --bump` 同步版本和公网脚本，再执行 `npm run ui:check`。机器人平台通过 `libraries/ui` 转发到[CI 发布的包](./CI_UPDATES_ZH.md#共享组件包)。管理台页面与外壳直接从 `manager-ui` 各子路径导入共享组件，不再保留本地同名包装实现；主题与动效统一由库 `PlatformTheme`（内部启动 `observeEntrances`、溢出文本观察与库的 `ConfigProvider` 令牌）驱动，右上角不再放置旧自定义版本胶囊。宿主词典、Kubai 图标与 AI 错误格式化经 `UiDefaultsProvider` 在根部注入一次（并由 `lib/uiDefaults.ts` 注册模块级回退工厂，保证独立渲染子树也使用当前语言词典），Kubai 图标经 `Icon` 组件传入。新增通用组件（`AiAction`、`CalendarIntervalEditor` 多语言版、`ContentStatistics`、`ProgressBar`、`CaddyIcon`、错误边界视图）已并入包内导出。Ant Design 6 基础控件（`Input`、`Select`、`Form`、`Modal` 等）继续直接从 `antd` 导入。

应用在入口用 `StyleProvider layer` 管理 CSS 级联，通过 `AppearanceProvider` 把同一套配色送入 `ConfigProvider` 和 CSS 变量，Ant Design `App` 提供当前主题下的反馈与确认。Ant Design 基础圆角为 4、8、12px，共享表面轮廓为 6、12、20px。普通文字、主操作填充、选中态和焦点分别使用各自的语义色，状态色独立于强调色。操作栏内容溢出时提供具名的可聚焦滚动区，减少透明度及强制配色使用实色表面。

复合输入只在外沿绘制一圈 2px 焦点线，间隔 2px。下拉按钮宽度由布局决定，菜单按字体实测。触发器能放下全部文字时等宽，否则使用最长与最短文字宽度的均值，加上内边距和勾选空间。仅实际溢出的单行文字滚动，悬停、后台、离屏或减少动态时暂停。列表单元格用 `TableText` 保留可复制原文，仅溢出时进入 Tab 顺序并在悬停或聚焦时显示全文。

并列属性用 `InlineMeta`，说明和状态用 `MetaStack`，确认框的动作与对象用 `DialogTitle`，下拉项和选中值分别用 `OptionItem` 与 `OptionLabel`。整页状态放页头，单卡状态放卡头，同一状态只显示一次。

登录与绑定页调用 `manager-ui` 的 7.2 秒极光、整段标题和宣传语入场。认证成功后，从点击位置或键盘选中的按钮中心展开全屏波纹。只采集排除输入、身份和告警后的登录画面。浏览器按视口坐标对工作区和隔离帧实时折射，波峰经过后轻微回弹。登录快照缺失时仍可对工作区施加位移。暂停、减少动态、强制配色或后台时跳过。WebGL 2 不可用时跳过或短暂淡出。随包保留 [distortion-waves 的 MIT 许可](../frontend/public/licenses/distortion-waves.txt)。

按钮组使用 `--control-gap`（8px），只读标签组使用 `--tag-gap`（4px），紧凑面板标题区换行时行距为 4px。相册和装饰排班的排序手柄固定在起始列。行内动作只在当前记录的状态下可用时渲染；可用但被阻断的按钮经 `ActionButton` 的 `disabledReason` 说明原因。

点击相册缩略图可打开全屏灯箱，点击标题可查看或编辑照片资料。灯箱读取当前作用域中最大的衍生图，沿用列表筛选和排序结果，支持双指缩放、键盘翻页和滑动切换。桌面端在左侧放置缩略图，在照片下方展示拍摄参数。手机端将缩略图移至底部，通过“详情”查看拍摄资料。灯箱使用 [Ramka](https://github.com/arturbien/ramka)，其 [MIT 许可证与第三方声明](../frontend/public/licenses/ramka.txt) 随控制台分发。

| 场景 | 调用方式 |
| --- | --- |
| 页头筛选、页签和操作 | 始终调用 `usePageHeader({ leading, content, actions }, enabled)`。页签使用 `PageTabs` 和 `usePageQuery`。若单独挂载页面，可依 Hook 的返回值渲染本地操作栏 |
| 行内或页头的分裂按钮 | 主 `Button` 直接执行默认动作。`Space.Compact` 内在其后放 `Dropdown placement="bottomRight"`，包裹带 `aria-label` 和 `aria-haspopup="menu"` 的 `ellipsis` 图标 `Button`，整组作为一个条目参与间距。不使用已弃用的 `Dropdown.Button`，也不用 CSS 旋转图标充当下拉指示 |
| 信息区、表单和加载 | `Panel` 提供标题、状态、操作和区块加载。字段采用 Ant Design `Form.Item`、`Input` 或 `Select`。页面首载使用 `PageLoading`，刷新同一授权范围和查询时保留已加载的数据与当前选择 |
| 比较同一组字段 | `TablePanel` 管理标题、操作和外框，`DataTable` 管理表头与列。以稳定业务 ID 作 `rowKey`，排序在服务端分页前完成。上下层记录共用列时用树形 `children`（友链分组、城市与地点），分组行只作汇总。分批列表点击按钮加载下一批。加载按钮、指示器和最终总数共用 40px 页脚 |
| 浏览和编辑一维条目 | 社交链接采用 Ant Design `Listy`，以稳定的草稿行键保持输入和焦点。记录比较用 `DataTable` |
| 请求结果和危险确认 | `useFeedback()` 将短反馈交给 `Message`，将错误或持久反馈交给 `Notification`。同一操作可用 ID 更新结果。破坏性操作写明对象、影响及能否恢复，复用 `useConfirmDialog` 让取消按钮优先获焦 |
| 状态、读数和机器标识 | 使用 `StatusTag` 表达有文字的状态，用 `NumericReadout` 表达读数，用 `VersionText`、`VersionBadge` 表达表格内版本标识。侧栏版本胶囊与平台更新等进度展示分别调用库 `StatusPopover`（`placement="topLeft"`）与 `ProgressBar`。仅执行中的任务按阶段展示进度，终态以回执的 `status` 为准 |
| 功能图标 | 从 `components/icons/Icon` 使用 `<Icon name="refreshCw" size={16} />`，由所在控件提供可访问名称。使用 MIT 许可的 Kubai Line v2.1.0 单色轮廓；鼠标进入所在控件或实际激活时，由 Kubai Line 动效引擎按图层播放该图标的语义动效（旋转、绘制、跳动等）并回到静态，触屏与触控笔只在激活时播放，减少动态时保持静止 |

管理台使用 Kubai Line v2.1.0 的 MIT 许可轮廓图层与动效定义，图标表 `components/icons/kubai/line-icons.ts` 由同一版本的 `icons-line` 生成；动效引擎 `line-motion.js` 按 Kubai Icons License 使用，不再使用 CSS 位移。两份许可随前端发布在 `/licenses/kubai-icons.txt` 与 `/licenses/kubai-icons-license.txt`。Ant Design 内部的控件语义图标由组件维护，Simple Icons 和项目资源用于品牌标识。

依赖声明以 [frontend/package.json](../frontend/package.json) 为准。

| 依赖 | 声明基线 |
| --- | --- |
| Ant Design | `^6.7.2` |
| manager-ui（共享 UI 源码包） | 归档文件名和版本由 [UI 包清单](../packages/manager-ui/package.json) 派生 |
| React、React DOM | `^19.2.8` |
| Simple Icons | `^16.36.0` |
| Vite、React 插件 | `^8.2.2`、`^6.0.2` |
| TypeScript、Node.js | `^5.9.3`、`>=22.13.0` |

### 嵌套表面圆角

列表、API 折叠面板和相册地图的外框使用 20px。列表标题、折叠触发条和贴边地图告警各按 1px 边框内缩计算邻接角，连续表格和折叠条在内部接缝保持直角。日期时间浮层由外框统一裁切。下拉列表的 4px 内缩对应 16px 贴边圆角，普通条目使用 12px。虚拟列表由实际滚动视口承接贴边轮廓，相邻选中项的连接角保持直角。

右侧抽屉的外露左角跟随与视口左边缘的净距，最大 20px。贴右边的角及全宽时的四角保持直角。色盘只在贴近弹层的上两角扣除 12px 内缩。桌面相册灯箱按外框、描边与实际内缩计算邻接控制的圆角，手机全屏灯箱贴齐视口。独立地图使用 12px，贴满相册地图外框时由外框裁切。各处以 `border-radius` 提供普通圆角回退。 [共享表面](../frontend/src/styles/surface-geometry.css) · [列表外框](../frontend/src/styles/pages.css) · [相册灯箱](../frontend/src/pages/content/albums/lightbox.css)

### 侧栏版本胶囊与状态过渡

两个平台在侧栏账号按钮下方使用 `StatusPopover`，设置 `placement="topLeft"` 让详情向上展开。展开档保留来源，52px 图标栏隐藏来源。版本号用等宽字体，上行放大年度段，下行以较小字号显示其余部分。例如 `27.12.9` 上行显示 `27`，下行显示 `12.9`。只有年度段时单行居中。超长内容按行省略，可访问名称与详情保留完整版本。开合详情时按钮文字与排布保持不变。

管理台复用[版本浮层动效](../packages/manager-ui/src/motion/pillBounds.ts)。胶囊底板向两侧各舒展 2px。详情面板以按钮和面板水平重叠区域的中点为锚，等比放大并向上移动 6px。正文同步上移 4px 淡入，收起时在前 70% 的时间内淡出。鼠标展开和收起分别用 240ms、160ms，触屏用 300ms、210ms，键盘用 180ms、120ms。开启减少动态效果后仅做 120ms 淡变。首次加载在详情内显示四条波形，为服务版本和提交标识预留位置，数据返回后原位淡入。

点击胶囊或按 Enter、空格键展收详情，Esc 收起并归还焦点到触发按钮。详情内容保持管理台版本构建号、运行服务版本与提交（首次展开请求 `GET /api/v1/version` 并缓存结果，失败显示版本未知并在重开时重试）。[StatusPopover](../packages/manager-ui/src/operationbar/StatusPopover.tsx) · [PlatformVersion](../frontend/src/components/layout/PlatformVersion.tsx)

## 源码对应关系

| 来自 robot-platform 的实现 | FuyaoManager 中的落点 |
| --- | --- |
| `libraries/ui/` 全量组件、布局、动效、操作栏、主题与样式（来源基线 `7249b7bf`），加 FuyaoManager 本地通用组件 | 权威源码已迁入 [packages/manager-ui](../packages/manager-ui/)；`manager-ui` 导出 `Panel`/`TablePanel`、`DataTable`、`ProgressBar`、`AiAction`、`ContentStatistics`、`CalendarIntervalEditor`、`UiDefaultsProvider`、`ActionButton`（`blockMode`/`onTrigger`）、`StatusTag`、`TableText`、`InlineMeta`、`MetaStack`、`DialogTitle`、`OptionItem`、`OptionLabel`、`NumericReadout`、`PageLoading`/`LoadingState`、`VersionText`、`LoadMore`、`VersionBadge`/`VersionPopover`、`PageHeader` 插槽与 `PageTabs`、`ReorderHandle`、`AnchoredDrawer`、`AnchoredMenu` 等，全部由页面直接导入 |
| 共享表格与列配置 | [DataTable](../packages/manager-ui/src/components/DataTable.tsx) · [TableText](../packages/manager-ui/src/components/TableText.tsx) · [tableSort](../packages/manager-ui/src/components/tableSort.ts) |
| `libraries/ui/PlatformTheme.tsx`, `overflowText.ts` | [select](../packages/manager-ui/src/theme/controlTheme.ts) · [textOverflow](../packages/manager-ui/src/components/textOverflow.ts) |
| [manager-ui/motion](../packages/manager-ui/src/entries/motion.ts) | [loginWave](../packages/manager-ui/src/motion/loginWave.ts) · [useLoginWave](../frontend/src/components/auth/useLoginWave.ts) |
| `docs/架构规范/前端页面布局规范.md`（`b1db1edd`）与 `libraries/ui/styles/panel.css` | `styles/pages.css` 的响应式 12 列网格、常规面板与独立列表 |
| `frontend/components/platform/sidebar/SideMenu.tsx` 与 `frontend/styles/sidebar/sidebar.css`（`68c35993`） | `Sidebar`、`sidebarMode.ts` 与 `styles/sidebar/sidebar.css` 的侧栏双态、固定图标轴和选中指示器 |
| `frontend/lib/workspaceNavigation.ts`（`4d5a679e`） | `lib/navigation/query.ts`，由页面校验并更新查询参数 |
| `modules/frontend-updates/ui/src/PlatformComponentsPage.tsx`（`c838b03f`） | 平台更新和 GitHub 主题来源复用维护表格，用应用版本作为主显示。参考平台没有更新日志视图；本仓的更新日志为更新器任务流水，用 `--font-mono` 等宽排版并随工作区整体滚动，控制台与程序版本分列并各自更新、回滚（控制台只切换更新器指针，见 [CI_UPDATES_ZH.md](./CI_UPDATES_ZH.md#前后端分离更新)） |
| `frontend/components/platform/operationbar/TopBar.tsx`、`useToolbarScroll.ts` 与 `libraries/ui/operationbar/operationbar.css` | `TopBar`、`useToolbarScroll` 与 `styles/statusbar/statusbar.css` 的单行操作栏；`PlatformVersion` 展开查看运行服务版本和提交 |
| Skiper UI 41 | [ProgressiveBlur](../packages/manager-ui/src/layout/ProgressiveBlur.tsx) 统一绘制边缘，`styles/shell.css` 按滚动位置控制显隐，顶栏支持实色回退 |
| `libraries/ui-sdk/src/scrollFade.ts` 与 `scroll-fade.css` | [manager-ui/motion/scrollFade](../packages/manager-ui/src/motion/scrollFade.ts) 的滚动边缘计算，驱动底边模糊的显隐 |
| `libraries/ui-sdk/src/status.css` 与 `loading.css` | `styles/base.css` 的状态标签和加载状态规格 |
| `libraries/ui/styles/base.css` 与 `controls.css` | `styles/base.css` 与 `styles/pages.css` 的界面标题排版、按钮按压反馈和操作按钮禁用提示 |
| `libraries/ui/styles/forms.css` 与 `stage.css` | `styles/pages.css` 的桌面控件密度与两列表单栅格；`lib/navigation/pageTransition.ts` 与 `styles/shell.css` 的页面切换过渡 |
| `libraries/ui/operationbar/StatusPopover.tsx` 与 `pillMotion.ts`（`a99193ee`、`f5f1b9ae`） | 侧栏 `PlatformVersion` 直接调用库 `StatusPopover` 做胶囊与详情形变衔接 |
| `libraries/ui/styles/panel.css` 与 `surface-geometry.css`（`d3e4e8ff`、`a99193ee`） | 共享列表外框、行分隔线及语义圆角 |
| `modules/login/ui/src/LoginAurora.tsx`、`LoginSurface.tsx` 与 `login.css`（`b336dd75`） | 登录与绑定页使用 `manager-ui` 的 `LoginAurora`，公网说明页通过 `ui:sync` 生成的 `deploy/fuyao-admin/static-page/aurora-*.js` 复用同一绘制和播放逻辑。公网访问说明页作为独立站点出现在平台首页。站点所有者以平台管理员身份配置标题、提示语、内置模板、配色和背景，并通过站点的 Caddy 入口管理已登记的公网配置 |
| `libraries/platform-ui/components/AppearanceProvider.tsx` 与 `libraries/platform-ui/lib/appearance.ts` | `lib/theme` 的浏览器级明暗模式、12 个强调色预设、自定义颜色和个人内容底色（`3ce49448`） |
| FuyaoDecorations（`frontend/vendor/`） | 共享 npm 包提供插画、四季装饰、飘雪、烟花、预设及区间匹配。管理台负责中英标签、规则顺序与覆盖项的持久化，以及装饰的显示准入。农历日期及节气由 tyme4ts 计算，[MIT 许可](../frontend/public/licenses/tyme4ts.txt)随控制台分发 |
| `frontend/styles/shell.css` 的 `.workspace-surface`、`.workspace` 与 `scroll-edge-blur` | `styles/shell.css` 的到边滚动：桌面端滚动面上探至顶栏下方并延伸到窗口底边，列表随正文滚动、表头吸顶于模糊带下方（有列表标题时紧随标题），编辑器伸展页贴到窗口底边 |
| `libraries/core/temporal.ts`（`165a6512`） | `lib/time/temporal.ts` 优先使用全局原生 Temporal，回退到同一兼容库。兼容库及 JSBI 许可在 `/licenses/` |
| `frontend/components/platform/sidebar/kubai/line.js` 与 `line-motion.js` | `components/icons/kubai/` 的 Kubai Line 渲染器与动效引擎；`Icon` 挂载时把悬停与激活动效绑定到所在控件 |

页面入口集中在 `App.tsx` 和 `lib/navigation`，页面位于 `pages/`，按路由路径逐级分目录，页面专属控件、逻辑与样式随页存放；共享表格、面板、按钮、状态标签和版本胶囊由 `manager-ui` 直接提供，本地 `components/` 仅保留外壳、错误边界路由绑定等业务适配。相对导入只指向同层或下层：`lib`、`components`、`pages` 依次向上依赖，入口文件不受限制，组合多个页面的组件归 `pages/`。`tests/frontend/src/boundaries.test.ts` 校验导入方向，并校验 `App.tsx` 的页面登记表覆盖全部导航项。页面切换过渡由 `withPageTransitions` 在路由器入口（`main.tsx`）集中启用，各导航调用点与链接无须逐个传 `viewTransition`；只对改变路径的前进导航及对应的前进后退生效。应用入口通过 `StyleProvider layer` 让共享样式与组件令牌参与明确的级联。站点权限、会话、日期偏好与静态发布沿用 FuyaoManager 的业务边界。

## 适配边界

平台主题目录负责检查已配置的 GitHub 来源、安装版本和删除登记。选择站点后，在该站点的部署工作区打开指定版本。部署记录按构建或上传的网站包组织，同行提供预览、部署状态和发布操作。展开记录可查阅历次发布、失败原因及回滚。当前生效版本以服务端发布指针为准。旧主题、构建、部署任务及发布链接继续定位原视图或记录。

原通用组件核对基线为 robot-platform `dev` 提交 `34a4b2fb`（前端 `27.58.1`）；本次全量迁入的 `libraries/ui` 源码取自 robot-platform `dev` 提交 `7249b7bf`，此后唯一维护入口为 `packages/manager-ui`。仓库独立构建，不依赖同级检出。

后端参考 `43f0f670`、`2b49c132`、`b5223cb8` 按业务归属整理 HTTP 登记，保留同包的运行状态和现有 OpenAPI 契约。源项目的账号授权预设和工作区归档回退（`bd11ea24`、`12d9e487`）基于其工作区及归档模型。FuyaoManager 由平台角色、站点成员角色和工作区能力共同控制访问。整体职责与数据走向见[架构](../README_ZH.md#系统架构)。

设备、驱动、驾驶舱和监控工作台属于机器人业务。装饰随管理台构建交付，FuyaoDecorations 为每个命中效果创建独立图层。构建预览独立打开，以全高 iframe 隔离来源。临时连接失败时保留内容并显示重连状态，探测确认访问失效或租约结束时关闭预览。宽屏与窄屏侧栏均保留浏览器原生链接行为和草稿保护。到边滚动沿用机器人平台的滚动面。工作区统一提供与侧边一致的底部留白。桌面文章编辑器使用独立滚动面并贴到窗口底边。桌面 `.shell-content` 的顶部留白由 `::before` 占位，避免 Chromium 将内边距计入吸顶偏移。启用列头吸顶的表格通过 `TablePanel` 将列表标题高度写入 `--panel-heading-block`。文章列表的列标题随行滚动。带 `scroll.x` 的表格保留 Ant Design 内层横向视口。
