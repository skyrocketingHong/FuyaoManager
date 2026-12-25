# manager-ui 维护约定

- 本目录是共享 UI 组件、布局、动效、操作栏、主题与样式及相关纯辅助逻辑的**唯一权威源码**。FuyaoManager 与机器人平台通用组件都以此为准。
- 消费方（FuyaoManager `frontend/`、机器人平台 `libraries/ui` 转发层）只消费本目录打包出的版本化 tgz，不直接改消费方的生成转发 shim，不把运行数据写回 `src/`。
- 边界：组件只依赖 `react`、`react-dom`、`antd`、`clsx`、`lucide-react`、`tyme4ts`、`@js-temporal/polyfill` 及包内相对路径；`fuyao-decorations/calendar` 仅用于历法组件（可选 peer）；`@ant-design/plots` 仅用于 `src/charts/`（可选 peer）。不得引入宿主会话、接口客户端、权限 store 或平台私有类型。
- 多语言：通用组件文案经 props（`label`、`labels`、`tableTitle`、`popoverLabel`、`messages` 等）传入，包内仅保留中文默认值供未传参调用；宿主（FuyaoManager）用自己的 i18n 词典传值。
- 公开 API：入口为根 `.`、`/buttons`、`/cards`、`/tables`、`/indicators`、`/forms`、`/operationbar`、`/theme`、`/motion`、`/styles.css`，以及 `components/*`、`motion/*` 等深路径。新增导出避免重名冲突，新增组件导出放在对应分类入口文件。
- 版本：包版本用 Y.M.P，遵循项目 SemVer 与版本规则；每次同步到 `vendor/` 前必须升补丁或经批准的更高段版本，不覆盖已进入任一消费方 `vendor/` 的同版本 tgz。版本同步由根目录 `scripts/sync-manager-ui.mjs` 完成。
- 改动后验证（捕获命令自身退出码）：在本目录执行 `npm run build`、`npm test`（先构建再 vitest，含边界测试）；随后在 FuyaoManager 根执行 `npm run ui:sync` 更新 vendor tgz 与消费方引用，并用 `npm run ui:check` 核对 tgz 与源码构建一致。
- 许可证与署名：`NOTICE.md` 和 `licenses/` 须随第三方依赖变化同步；中英 README 同步更新导出、用法与命令。公开安全：只写相对路径与脱敏示例，不写个人绝对路径、设备标识或私有配置。
