<p align="center">
  <a href="README.md">English</a> | 简体中文
</p>

<p align="center">
  <img src="frontend/public/favicon.svg" alt="FuyaoManager 图标" width="88">
</p>

<h1 align="center">FuyaoManager</h1>

<p align="center">
  自托管的静态网站内容管理与发布平台。
</p>

<p align="center">
  <a href="https://github.com/skyrocketingHong/FuyaoManager/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/skyrocketingHong/FuyaoManager/ci.yml?branch=main&amp;label=CI" alt="CI 状态"></a>
  <img src="https://img.shields.io/badge/Go-1.27-00ADD8?logo=go&amp;logoColor=white" alt="Go 1.27">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&amp;logoColor=000000" alt="React 19">
  <img src="https://img.shields.io/badge/Ant_Design-6-1677ff?logo=antdesign&amp;logoColor=white" alt="Ant Design 6">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue" alt="AGPL-3.0-only 许可证"></a>
</p>

FuyaoManager 是一套自托管的多站点内容管理与发布平台。你可以在同一个后台里写博客、整理相册、记录足迹、维护友链，再调用独立的外部主题构建静态网站，完成私有预览、一键上线和随时回滚，同时把 Caddy 反向代理配置和平台自身更新一并管起来。

主题作为独立项目通过版本化契约接入平台。首个接入的主题是 [FuyaoHomepage](https://github.com/skyrocketingHong/FuyaoHomepage)（主题 ID 为 `fuyao-homepage`）；即使暂未安装任何主题，FuyaoManager 也能正常启动并运行。

## 核心功能

- **共享内容库与独立站点工作区**：在一个后台里统一维护博客、相册、足迹和友链，既可以让多个站点共享平台内容库，也可以按站点分别使用独立内容。文章支持 Markdown 预览、自动目录、分类标签和媒体管理；相册自动提取 EXIF 信息并生成缩略图。
- **相册与旅行**支持批量上传照片、设置位置公开范围、记录多次到访，并把地点与照片、游记关联起来。站点所有者可在站点设置中管理赞赏渠道。详见[内容工作区](docs/CONTENT_WORKSPACES_ZH.md)。
- **私有挑战月历**供管理员在伴生服务页面查询 Apple Watch 挑战。月历读取已有日历文件，不新增公开入口。
- **外部主题与隔离构建**：支持运维从本地登记主题，也支持管理员直接从受信的 GitHub 仓库安装主题。每次构建都会冻结当前内容快照并在独立副本中执行，不会改动原始主题文件。
- **私有预览、上线与回滚**：每次构建完成后，都可以启动带一次性访问令牌的临时私有预览，确认效果后再正式切换线上版本。历史发布版本保持只读，随时可以一键回滚或清理不再需要的构建产物。
- **Caddy 托管与既有站点接管**：根据平台状态渲染并应用 Caddy 配置，按站点控制公网或内网访问。服务器上原有的静态网站也可以在保留既有规则的前提下纳入统一管理，并可选展示 Cloudflare 每日流量快照。
- **通行密钥认证与权限审计**：日常登录直接使用通行密钥（Passkey），首次初始化和账号找回通过命令行签发一次性验证码。管理员可以管理用户账号、分配逐站权限、随时撤销登录会话和通行密钥，并按条件检索操作日志。
- **CI 构包与网页端更新**：通过 GitHub Actions 构建并发布经过校验的 Linux 程序包，由独立的 systemd 更新管理器在服务器侧负责下载、校验、版本通道、固定版本以及启动失败自动回退，管理员直接在控制台操作更新并查看任务记录。
- **Caddy 应用配置**支持按授权字段生成表单，也可编辑原生 JSON。验证后对比当前值和候选值，应用时核对运行配置，并可恢复上一版。
- **服务器资源与清理**显示主机、进程、磁盘和网络数据。管理员可按清单清理受管范围内的闲置 Docker 镜像和旧程序包，保留在用资源及回退版本。
- **伴生服务管理**：支持在管理台管理已配置的伴生服务（如 Apple Watch 挑战雷达），包括部署运维暂存的 Docker 镜像、控制服务启停、查看近期日志及预览已发布的日历文件。
- **现代管理台**：基于 React 19 和 Ant Design 6 构建，提供中英文切换、浅色和深色主题、可折叠的分组侧栏，以及保存在浏览器中的个人外观、时区和日期格式设置。

### 站点液态玻璃

在「站点 → 部署 → 主题」选择支持液态玻璃的 Fuyao Homepage 版本，可为浅色和深色分别调整染色、模糊、高光、阴影，并设置折射、背景适配和内容圆角。切换预设保留颜色、浓度、适配和形状。拖动预览卡片或用方向键移动，按 Home 归位。预览背景可选本机图片或视频，文件留在当前浏览器。

可视化编辑和 JSON 共用同一份草稿。调整时只更新本地示例，切换到「原始效果」可对照已保存的设置。使用「保存并构建预览」检查整站，发布仍需单独操作。旧主题继续使用原有表单或 JSON。

管理台随包提供经过审核的渲染源码，位于 `frontend/src/lib/themes/glass/`。维护者可在仓库根运行 `node scripts/sync-glass.mjs ../FuyaoHomepage/site` 同步经核对的版本，用 `node scripts/sync-glass.mjs --check` 检查副本摘要。常规构建无需主题检出。渲染代码改编自 Kubai087 的 [Glasswork](https://github.com/kubai087/glasswork)，保留 [MIT 许可证](frontend/public/licenses/glasswork.txt)。

## 技术栈

| 层级 | 选型 |
| :--- | :--- |
| 后端 | Go 1.27、PostgreSQL 18（`pgx`）、JSON Schema draft 2020-12 |
| 管理台 | TypeScript、React 19、Vite 8、Ant Design 6、Kubai Line 图标、Simple Icons |
| 契约 | OpenAPI 3.2.1（管理接口）、JSON Schema（主题契约） |
| 反向代理 | Caddy（站点源配置和原生应用子配置） |

## 环境要求

- Go 1.27 或更高版本
- Node.js 22.13 或更高版本（用于构建前端和运行相册索引）
- PostgreSQL 18（本地或远程均可，数据库迁移通过 CLI 执行）
- 可选：一个符合主题契约的外部主题（例如已安装依赖的 [FuyaoHomepage](https://github.com/skyrocketingHong/FuyaoHomepage)）；未登记主题时平台仍可正常启动并显示空主题目录

## 快速开始

1. 在仓库根目录构建共享 UI 包和管理台。

```bash
npm run frontend:install
npm run api:generate
npm run frontend:build
```

2. 准备后端依赖、执行数据库迁移、创建首个管理员并启动服务：

```bash
cd backend
npm --prefix album-indexer ci --ignore-scripts
export FUYAO_ADMIN_DATABASE_URL='postgres://fuyao:password@127.0.0.1:5432/fuyao_admin?sslmode=disable'
go run ./cmd/fuyao-admin migrate
go run ./cmd/fuyao-admin init-admin --username admin --display-name 管理员
go run ./cmd/fuyao-admin serve
```

3. 如需前端本地开发热更新，另开终端启动 Vite 开发服务器（自动将 `/api` 代理到 `127.0.0.1:8787`）：

```bash
npm run frontend:dev
```

4. 在浏览器中打开管理台，输入 `init-admin` 打印的一次性初始化码并绑定通行密钥，即可进入后台。

5. 如需立即构建站点，可登记一个本地主题：

```bash
cd backend
go run ./cmd/fuyao-admin register-theme \
  --db "$FUYAO_ADMIN_DATABASE_URL" \
  --contracts ../contracts/theme \
  --root /path/to/FuyaoHomepage/site
```

## 常用命令

前端与接口契约命令在仓库根目录执行：

| 命令 | 用途 |
| :--- | :--- |
| `npm run version:show` / `version:check` / `version:sync` | 查看版本，校验或重新生成前后端版本文件 |
| `npm run build:bump` / `npm run version:set -- Y.M.P` | 记录一批 Beta 或从末版 Beta 生成正式版本 |
| `npm run frontend:install` | 安装共享 UI 包的依赖，构建并校验 `manager-ui`，再安装管理台依赖 |
| `npm run frontend:dev` | 启动 Vite 开发服务器（端口 5174，代理 `/api` 到后端） |
| `npm run frontend:build` | 执行 TypeScript 类型检查并生成前端生产构建 |
| `npm run frontend:check` / `frontend:test` | 运行类型检查 / Vitest 前端测试 |
| `npm run api:generate` / `api:check` / `api:lint` | 生成 OpenAPI 类型定义、检查契约漂移、校验 OpenAPI 规范 |

后端 CLI 命令在 `backend/` 目录执行（或直接使用编译后的 `fuyao-admin`）：

| 命令 | 用途 |
| :--- | :--- |
| `fuyao-admin migrate` | 执行全部数据库迁移 |
| `fuyao-admin serve` | 启动管理 API（设置 `FUYAO_ADMIN_UI_DIR` 时同时提供管理台页面） |
| `fuyao-admin init-admin` | 创建首个管理员并打印一次性初始化码 |
| `fuyao-admin login-code` | 为已有账号签发一次性验证或恢复码 |
| `fuyao-admin revoke-sessions` | 撤销指定用户的活跃登录会话 |
| `fuyao-admin register-theme` | 校验并登记或刷新本地主题 |
| `fuyao-admin validate-theme` | 按主题契约检查主题目录 |

后端集成测试与前端测试的详细运行方式见 [backend/README_ZH.md](./backend/README_ZH.md) 与 [tests/README_ZH.md](./tests/README_ZH.md)。

## 系统架构

```mermaid
flowchart LR
  Console["管理台（React + Ant Design）"] -->|/api| API["Go 管理服务"]
  API --> DB["PostgreSQL：文章、站点与发布记录"]
  API --> Store["内容库：相册、足迹、友链与配置"]
  API --> Builder["构建执行器与相册索引器"]
  Builder --> Preview["私有预览（令牌门控）"]
  Builder --> Releases["只读发布与原子切换"]
  API --> Edge["受管 Caddy 边缘代理"]
```

- **契约约束**：`contracts/openapi/openapi.yaml` 定义管理台 HTTP 接口，`contracts/theme/` 定义主题清单、构建输入和发布元数据的 JSON Schema，由后端和外部主题共同遵守。
- **内容与构建分离**：文章、分类、标签和文章媒体统一存放在 PostgreSQL，相册、足迹、友链和站点配置则保存在各自的文件目录中。每次构建先冻结所选内容快照再调用主题，预览和发布只读取这份冻结产物。
- **程序更新与站点发布解耦**：平台自身的程序与管理台升级由独立的更新管理器负责，各站点对外展示哪一版静态内容则由各自的发布指针控制。

## 项目结构

```text
FuyaoManager/
├── backend/       # Go 管理服务、CLI、PostgreSQL 存储、相册索引器与 Go 测试
├── frontend/      # React + TypeScript + Ant Design 管理台
├── packages/manager-ui/  # 共享 UI 组件源码和独立 npm 包构建工具
├── contracts/     # OpenAPI 接口定义与主题 JSON Schema 契约
├── deploy/        # systemd 单元、环境样例、公网静态页与 Caddy 部署模板
├── docs/          # 管理、内容工作区、Caddy、CI 更新与界面设计文档
├── scripts/       # 仓库维护与版本同步脚本
└── tests/         # 镜像 frontend/src 的前端测试套件与共用夹具
```

## 部署

生产部署模板（包括 systemd 服务单元、环境变量样例、公网入口静态页和 Caddy 辅助脚本）位于 [deploy/fuyao-admin/](./deploy/fuyao-admin/)。线上部署直接使用经过校验的 CI 构建包，并支持在同一 HTTPS 域名下，向公网返回独立静态提示页、仅允许内网入口（如 Tailscale）访问真实管理台。

## 相关文档

| 文档 | 说明 |
| :--- | :--- |
| [CONFIGURATION_ZH.md](./CONFIGURATION_ZH.md) | 环境变量与运行时配置说明 |
| [CHANGELOG_ZH.md](./CHANGELOG_ZH.md) | 版本更新记录 |
| [docs/CONTENT_WORKSPACES_ZH.md](./docs/CONTENT_WORKSPACES_ZH.md) | 平台内容库、逐站内容来源与发布流程 |
| [docs/ADMINISTRATION_ZH.md](./docs/ADMINISTRATION_ZH.md) | 账号管理、权限、操作日志、个人偏好、服务接入与 GitHub 主题安装 |
| [docs/CADDY_INTEGRATION_ZH.md](./docs/CADDY_INTEGRATION_ZH.md) | Caddy 站点托管、接管规则与预览入口 |
| [docs/CI_UPDATES_ZH.md](./docs/CI_UPDATES_ZH.md) | CI 构建包与服务端应用更新机制 |
| [docs/ADMIN_UI_GUIDE_ZH.md](./docs/ADMIN_UI_GUIDE_ZH.md) | 管理系统通用界面与交互设计指南 |
| [docs/UI_REFERENCE_ZH.md](./docs/UI_REFERENCE_ZH.md) | FuyaoManager 管理台实现与适配参考 |
| [contracts/theme/README_ZH.md](./contracts/theme/README_ZH.md) | 主题契约规范说明 |
| [deploy/fuyao-admin/README_ZH.md](./deploy/fuyao-admin/README_ZH.md) | 生产目录布局、低内存构建与伴生服务部署 |
| [backend/README_ZH.md](./backend/README_ZH.md) | 后端开发与 Go 测试说明 |
| [frontend/README_ZH.md](./frontend/README_ZH.md) | 管理台结构与开发命令 |
| [packages/manager-ui/README_ZH.md](./packages/manager-ui/README_ZH.md) | 共享 UI 组件和 GitHub Release 版本包 |
| [tests/README_ZH.md](./tests/README_ZH.md) | 前端测试结构与夹具说明 |

## 许可证

FuyaoManager 采用 [AGPL-3.0-only](./LICENSE) 许可证。外部主题项目保留各自的许可证。

## AI 辅助开发

本项目在开发过程中使用生成式 AI 协助编码。

[![Vibe PR](https://raw.githubusercontent.com/fenxer/llm-things/main/stickers/vibe-pr.svg)](https://github.com/fenxer/llm-things/blob/main/stickers/vibe-pr.svg)
