/** Public renderable exports. Aliases retain their public names for catalog search. */
export const controlFamilies = {
  Foundation: { name: "基础与排版", controls: ["Flex", "Space", "Typography", "Layout", "Masonry", "CaddyIcon", "InlineMeta", "MetaStack", "VersionText"], states: ["默认", "长文本", "紧凑", "高对比度"] },
  Action: { name: "操作", controls: ["ActionButton", "Button", "AiAction", "PressTarget", "RefreshButton", "RetryButton", "ReorderHandle", "ReorderFeedback"], states: ["默认", "悬停", "键盘焦点", "按下", "拖动", "加载", "禁用", "危险"] },
  Input: { name: "输入与选择", controls: ["AutoComplete", "Calendar", "CalendarIntervalEditor", "Checkbox", "ColorPicker", "DatePicker", "Form", "Input", "InputNumber", "NativeField", "OptionItem", "OptionLabel", "Radio", "Select", "SkinPicker", "GlassSettings", "Slider", "Switch", "Upload"], states: ["默认", "悬停", "焦点", "选中", "半选", "只读", "禁用", "错误", "警告", "展开"] },
  Navigation: { name: "导航", controls: ["Breadcrumb", "Carousel", "OperationBarItems", "PageTabs", "Pagination", "Segmented", "Steps", "Tabs", "ViewSwitchLabel"], states: ["默认", "悬停", "焦点", "激活", "禁用", "溢出"] },
  Surface: { name: "容器", controls: ["Collapse", "ContentSurface", "Panel", "ProgressiveBlur", "StandardCard", "StandardCardHeader", "TablePanel"], states: ["展开", "折叠", "加载", "内容溢出"] },
  Data: { name: "数据", controls: ["ContentStatistics", "DataTable", "Descriptions", "DeviceFacts", "DriverTable", "EventList", "Listy", "LoadMore", "StructuredData", "TableText", "TextTable", "Timeline"], states: ["加载", "空数据", "选中", "排序", "展开", "滚动", "异常"] },
  Overlay: { name: "弹层", controls: ["AnchoredDrawer", "AnchoredMenu", "DialogTitle", "Drawer", "Dropdown", "Modal", "Popconfirm", "Popover", "Tooltip"], states: ["打开", "切换皮肤", "关闭", "焦点恢复"] },
  Feedback: { name: "反馈", controls: ["Alert", "CardLoading", "Empty", "ErrorBoundary", "ErrorFallbackView", "LoadingState", "PageLoading", "RouteErrorView", "Skeleton", "Spin", "StatusTag", "SurfaceState"], states: ["加载", "空数据", "成功", "警告", "失败", "未知"] },
  Chart: { name: "图表", controls: ["PlatformChart"], states: ["折线", "面积", "柱形", "缺测", "缩放", "提示"] },
  Instrument: { name: "仪表", controls: ["AnimatedNumber", "BatteryGauge", "NumericReadout", "Progress", "ProgressBar"], states: ["零值", "变化", "满量程", "未知", "告警"] },
  Capsule: { name: "胶囊", controls: ["StatusCapsule", "StatusPopover", "StatusTriggerEffects", "VersionBadge", "VersionPopover"], states: ["收起", "展开", "附着", "进度", "充电", "暂停"] },
  Presentation: { name: "展示与登录", controls: ["LoginAurora", "LoginCaption", "LoginCarousel", "LoginHeading", "LoginMotionToggle", "LoginSubmitStatus", "LoginSurface", "LoginTitle", "PlatformMasthead", "TechnologyBackdrop", "ThemeRail"], states: ["默认", "长标题", "静态", "轻量", "标准", "增强"] },
} as const;
export type ControlFamily = keyof typeof controlFamilies;
