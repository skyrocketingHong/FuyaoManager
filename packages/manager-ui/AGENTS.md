# manager-ui 维护约定

- 本目录是共享 UI 组件、布局、动效、操作栏、主题与样式及相关纯辅助逻辑的**唯一权威源码**。FuyaoManager 与机器人平台通用组件都以此为准。
- 管理台安装源码构建出的版本化 tgz。外部消费方取 CI 发布的同版本归档，不直接改消费方生成的转发 shim，不把运行数据写回 `src/`。
- 边界：组件只依赖 `react`、`react-dom`、`antd`、`clsx`、`lucide-react`、`tyme4ts`、`@js-temporal/polyfill` 及包内相对路径；`fuyao-decorations/calendar` 仅用于历法组件（可选 peer）；`@ant-design/plots` 仅用于 `src/charts/`（可选 peer）。不得引入宿主会话、接口客户端、权限 store 或平台私有类型。
- 多语言：通用组件文案经 props（`label`、`labels`、`tableTitle`、`popoverLabel`、`messages` 等）传入，包内仅保留中文默认值供未传参调用；宿主（FuyaoManager）用自己的 i18n 词典传值。
- 公开 API：入口为根 `.`、`/buttons`、`/cards`、`/tables`、`/indicators`、`/forms`、`/operationbar`、`/theme`、`/motion`、`/styles.css`，以及 `components/*`、`motion/*` 等深路径。新增导出避免重名冲突，新增组件导出放在对应分类入口文件。
- 包版本独立，遵循根版本规则。已发布或已交付消费方的同版本 tgz 不可覆盖。改动后在本目录执行 `npm test`（先构建再 vitest，含边界测试），再按根约定同步和核验。Release 发布后才用 `npm run ui:sync -- --platform <检出>` 校验并导入外部工作区。
- 本包以本目录 `package.json` 独立计数。授权升版用根目录 `ui:sync -- --bump`（补丁）或 `ui:sync -- --set Y.M.P`，校验 `version:check` 和 `ui:check`。M 从 0 对应 A，Z 后 AA，换年才递增代数。归档和发布说明使用清单派生的 buildNumber，禁止借用宿主编号或 CI 运行号。
- 许可证与署名：`NOTICE.md` 和 `licenses/` 须随第三方依赖变化同步；中英 README 同步更新导出、用法与命令。公开安全：只写相对路径与脱敏示例，不写个人绝对路径、设备标识或私有配置。
