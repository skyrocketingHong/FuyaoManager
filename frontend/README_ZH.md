[English](./README.md) | **简体中文**

# FuyaoManager 前端

React、TypeScript 和 Ant Design 管理台提供平台内容、站点工作区、用户、操作日志及程序更新管理。页面位于 `src/pages/`，按路由路径逐级分目录（站点工作区为 `src/pages/sites/[siteId]/`，`/content/*` 与 `/sites/:siteId/*` 共用的页面为 `src/pages/content/`）；页面专属控件、逻辑和样式随页存放，`src/components/` 与 `src/lib/` 只放跨页共用代码。

管理员可在 `/caddy` 校验和应用获准的 Caddy 子配置，在 `/server` 查看资源和存储清单。配置要求与保护范围见 [Caddy 接入](../docs/CADDY_INTEGRATION_ZH.md)和[更新器清理](../docs/CI_UPDATES_ZH.md#清理旧镜像与程序版本)。页面布局、交互和回退规则见[设计指南](../docs/ADMIN_UI_GUIDE_ZH.md)与[组件参考](../docs/UI_REFERENCE_ZH.md)。

平台管理员可在 `/services/apple-watch-challenge-radar` 部署待发布的挑战雷达镜像、管理容器，并抓取运行或部署日志。打开已发布的日历文件可查看挑战日期和详情、查阅 ICS 源文件或下载。

共享面板、表格、标签、操作按钮、加载与版本胶囊、顶栏插槽与页签、锚定浮层和排序手柄由 [`manager-ui`](../packages/manager-ui/README_ZH.md) 提供。管理台负责词典、Kubai 图标动效和布局预设，Ant Design 6 基础控件直接从 `antd` 导入。

首次检出或依赖变化后，在仓库根目录运行 `npm run frontend:install`。该命令先安装共享包依赖，再通过 `ui:check` 构建共享包、核对清单和公网说明页的极光脚本，最后安装管理台依赖。管理台引用 `file:../packages/manager-ui/dist/manager-ui-<版本>.tgz`，生成的归档不提交到 Git。

修改共享组件源码后，运行 `npm run ui:sync -- --bump` 递增包的补丁版本，同步管理台清单和公网脚本。再运行 `npm run frontend:install` 安装新版本。`main` 分支通过 [CI 验证](../docs/CI_UPDATES_ZH.md)后，新版本会以 `manager-ui-vY.M.P` 标签独立发布到 GitHub Releases。外部项目可下载归档并用 `SHA256SUMS` 校验。

开发和验证命令均在仓库根目录执行。

```bash
npm run frontend:install
npm run frontend:check
npm --prefix frontend test -- --maxWorkers=2
npm run frontend:build
npm run api:generate
npm run api:check
npm run api:lint
npm run ui:test
npm run ui:check
npm run frontend:dev
```

管理台在登录后从 `/decorations/` 加载四季节景包。`frontend/vendor/` 中的固定版本 npm 归档用于回退，前端构建直接使用该归档。合并包首次使用时载入当前默认预设，排班编辑与其他外观偏好独立保存。

开发服务器将 `/api` 和 `/decorations/` 代理到本地后端。环境配置与登录方式见[项目说明](../README_ZH.md)。`src/lib/api/schema.d.ts` 由 `contracts/openapi/openapi.yaml` 生成。测试位于仓库根目录 `tests/`，镜像 `src/` 结构。[测试说明](../tests/README_ZH.md)
