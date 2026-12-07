[English](./README.md) | **简体中文**

# FuyaoManager 前端

React、TypeScript 和 Ant Design 管理台提供平台内容、站点工作区、用户、操作日志及程序更新管理。页面位于 `src/pages/`，按路由路径逐级分目录（站点工作区为 `src/pages/sites/[siteId]/`，`/content/*` 与 `/sites/:siteId/*` 共用的页面为 `src/pages/content/`）；页面专属控件、逻辑和样式随页存放，`src/components/` 与 `src/lib/` 只放跨页共用代码。

平台管理员可在 `/services/apple-watch-challenge-radar` 部署待发布的挑战雷达镜像、管理容器，并抓取运行或部署日志。打开已发布的日历文件可查看挑战日期和详情、查阅 ICS 源文件或下载。

在仓库根目录执行：

```bash
npm --prefix frontend install
npm run frontend:dev
npm run frontend:check
npm --prefix frontend test -- --maxWorkers=2
npm run frontend:build
npm run api:generate
npm run api:check
```

管理台在登录后从 `/decorations/` 加载四季节景包。`frontend/vendor/` 中的固定版本 npm 归档用于回退，前端构建直接使用该归档。合并包首次使用时载入当前默认预设，排班编辑与其他外观偏好独立保存。

开发服务器将 `/api` 和 `/decorations/` 代理到本地后端。环境配置与登录方式见[项目说明](../README_ZH.md)。`src/lib/api/schema.d.ts` 由 `contracts/openapi/openapi.yaml` 生成。测试位于仓库根目录 `tests/`，镜像 `src/` 结构。[测试说明](../tests/README_ZH.md)
