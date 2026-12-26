[English](./README.md) | **简体中文**

# 测试

非 Go 测试按被测代码所在目录组织。站点部署工作区测试位于 `tests/frontend/src/pages/sites/[siteId]/releases/`，对应 `frontend/src/pages/sites/[siteId]/releases/`。跨多个文件的用例放在它们最近公共目录旁，跨用例共用的夹具放在 `fixtures/`。Go 测试及其 `testdata/` 随被测包存放。

在仓库根目录执行以下命令。安装步骤先构建共享包 `manager-ui`，再将测试依赖安装到 `frontend/`。

```bash
npm run frontend:install
npm --prefix frontend run check
npm --prefix frontend test -- --maxWorkers=2
```

`frontend/vite.config.ts` 将测试根目录设为仓库根目录，并把 `frontend/` 之外文件的裸导入映射到其 `node_modules`。
