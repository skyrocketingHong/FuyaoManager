[English](./CI_UPDATES.md) | **简体中文**

# CI 构建与应用更新

项目用根 `package.json` 记录完整版本、Build Train 和不含 Beta 标记的序号。运行下列命令只需 Node.js 和 npm，可以离线执行。

- `npm run version:show` 查看展示版本与 Build Number。
- `npm run build:bump` 每批开发只运行一次。第一次将上次正式序号写入 `betaFrom`，之后每批加一。检查、重试和构建复用当前编号。
- `npm run version:set -- Y.M.P` 使用末版 Beta 源码生成正式版。以 `1A123` 为基线，三批开发得到 `1A9125`，此时补丁版为 `1A125`，次版本为 `1B3`。只有版本、构建标识等分发信息变更。
- `npm run version:check` 校验根清单、前端清单与 Go 默认版本是否一致。发生漂移先核对根清单，然后用 `npm run version:sync` 重新生成派生文件。

完整版本和构建号随 `/api/v1/version` 与 `release.json` 返回。无后缀的展示版本省略末尾零段，`27.0.0` 显示为 `27`。前端单独更新时，控制台和运行中的后端可显示不同构建。

GitHub Actions 使用 PostgreSQL 验证后端，构建前端并交叉编译 Linux amd64 应用和更新管理器。main、dev 通道继续用 `build-<run-id>-<attempt>` 定位不可变 CI 归档并核验来源。预发布说明中的 `Build` 字段记录产品构建号，旧归档仍可回退。PR 不发布部署包，真实主题联调保留手动触发。

更新架构与维护流程移植自机器人平台的 `deploy/server/manager`、`backend/internal/httpapi/platform_update.go`、`libraries/platform-ui/lib/platformMaintenance.ts` 和 `modules/frontend-updates/ui/src/PlatformComponentsPage.tsx`。GitHub 替代 GitLab，systemd 不可变程序目录替代 Docker 槽位。FuyaoManager 保留一个生产应用及 main、dev 两个更新通道，PostgreSQL、主题、站点数据、已发布网站和 Caddy 沿用现有持久位置。

## 共享组件包

共享包在 `manager-ui/package.json` 中单独记录正式构建号。次版本号决定字母（0 对应 A，25 对应 Z，26 对应 AA）。补丁版递增序号，新次版本从 1 开始，换年时再递增代数。首个带构建号的版本为 `27.2.6 (1C1)`，历史归档保持原样。

补丁版使用 `npm run ui:sync -- --bump`，获准的目标版本使用 `npm run ui:sync -- --set Y.M.P`。运行 `npm run version:check` 和 `npm run ui:check` 校验清单、构建号、前端引用和归档。重试时只运行检查。发布前核对上一正式标签、归档摘要和构建序号。

首次检出在仓库根运行 `npm run frontend:install`。它先安装共享包的依赖，再运行 `npm run ui:check`，从源码构建 `packages/manager-ui/dist/manager-ui-Y.M.P.tgz`，校验管理台的依赖版本和公网极光脚本，最后安装管理台依赖。修改包内容后运行 `npm run ui:sync -- --bump`，重新安装前端。Git 只保存源码与版本引用。

CI 在独立任务中构建并测试共享包。管理台核对 SHA-256 后安装该归档。后端、管理台和本次选定的主题联调全部通过后，CI 构建 Linux 应用包。只有最后的发布任务有仓库写权限。

- `main` 的推送或手动构建会为新包版本创建独立的 [GitHub Release](https://github.com/skyrocketingHong/FuyaoManager/releases)，标签为 `manager-ui-vY.M.P`，附件是管理台验证过的同一份 tgz 和 `SHA256SUMS`。它不会成为应用的 Latest，也不进入应用更新通道。发布渠道为 GitHub Releases，npm registry 保持关闭。
- 相同版本与摘要复用已有发布。摘要不同、标签被占用或发布不完整时停止。核对源码与构建环境后，为内容变化分配新版本，保留旧标签。重试发布时选择重新运行全部任务，让应用清单与尝试次数一致。
- `dev` 仅发布应用预发布版。PR 只验证。机器人平台需要离线归档时，发布后从本仓根运行 `npm run ui:sync -- --platform <检出>`。脚本按包清单版本下载 Release 资产，核对 GitHub 提供的 SHA-256 后写入目标 `vendor/` 并更新依赖。该操作与升版分开执行。

## 组件分工

| 组件                                | 职责                                                       |
| ----------------------------------- | ---------------------------------------------------------- |
| `.github/workflows/ci.yml`          | 共享包与应用测试、构包和发布                               |
| `scripts/publish-releases.mjs`       | 校验构建来源与摘要、发布共享组件和应用                     |
| `scripts/package-release.py`        | 交叉编译、构建身份、逐文件 SHA-256 清单和归档              |
| `backend/cmd/fuyao-manager-updater` | 独立且由 root 持有的 systemd 更新管理器                    |
| `backend/internal/platformupdate`   | GitHub 来源核验、解包、任务受理、切换日志、激活与恢复      |
| `/api/v1/admin/updates`             | 完整管理员和 CSRF 校验，通过固定 Unix socket 代理          |
| `/updates`                          | 检查版本、指定部署、通道、自动更新、钉定、回滚及任务和日志 |

## 从管理台更新

“组件更新”列出平台程序、控制台、Caddy 和装饰包。平台程序与控制台的运行版、候选版及确认框直接显示完整构建号，例如 `27 (1A99)`。旧包没有构建号时显示短提交标识。点击版本可查看完整提交和 CI 运行信息。Caddy 和装饰包沿用各自的上游版本。

平台程序行的更多菜单可选择指定构建。可回滚时，恢复操作位于各组件的更多菜单中。独立更新控制台会在确认时重新比对候选构建，更新器还会在受理锁内核对运行号和提交。完整更新同时切换平台程序和控制台。

“任务与日志”显示最近任务的执行阶段或最终回执，并可进入相关操作日志。审计记录中的请求成功只表示请求处理结果。请通过任务回执核对实际切换结果。“更新设置”管理通道、自动更新、钉定和 GitHub 只读令牌。

## 更新过程

管理器选择本仓库 `ci.yml` 的成功运行，排除 fork 和 PR。安装前重新核验具体运行及尝试次数，下载对应 Release 资产，核对 GitHub 提供的 SHA-256，以及清单中的仓库、提交、运行号、尝试次数、通道和架构。解包拒绝链接、重复条目、路径穿越及超限归档；逐文件核对 SHA-256，可执行文件须为 Linux x86-64 ELF。

程序包在停止应用前暂存完成。固定且由 root 安装的准备命令先备份 PostgreSQL 和配置，再以 `fuyao-admin` 身份执行候选 CLI。管理器持久记录切换任务，停止 `fuyao-admin.service`、原子切换 `current`、启动服务，并通过 `/api/v1/version` 核对完整提交。失败时恢复并验证上一程序；切换中断后，由重启的管理器恢复原任务，不重新提交部署。应用验证通过后，管理器从同一已校验包替换自身。

页面区分任务受理、验证成功、准备失败、已验证回退及需要运维处理的恢复状态。HTTP 请求中断后只读取原任务，不自动重发写操作。来源或通道变化会清除已检查候选；版本钉定同时阻止手动和自动部署。首次安装默认关闭自动更新，启用后每 5 分钟检查一次。

数据库 schema 变化需由运维单独迁移。博客数据库迁移须先停止写入并备份数据库及旧内容，再运行候选程序迁移并核对全部作用域，成功后切换服务。自动更新和回退只接受与当前程序 schema 相同的包；不同 schema 的旧程序不再显示为回退候选。程序回退不恢复数据库备份，也不覆盖网站内容。已发布网站使用各自的冻结产物，不随管理程序迁移改变。

## 安装与配置

首次安装由运维执行，服务器需安装 Python 3 及与数据库服务器兼容的 PostgreSQL 客户端工具。从成功 CI 预发布版本取得产物并验证资产摘要，切换前保留旧程序及数据库备份。管理器的 `stage` 运维命令与日常更新使用相同的程序包校验器：

```text
fuyao-manager-updater stage ARCHIVE NEW_RELEASE_DIR OWNER/REPO COMMIT RUN_ID ATTEMPT BRANCH --verified-download
```

安装 `fuyao-manager-updater.service`，将管理器程序置于 `/srv/fuyao-admin/updater/`，将 `prepare-update.sh` 安装为 `/usr/local/libexec/fuyao-manager-prepare`。这些文件及其父目录、`/srv/fuyao-admin/etc/{db.env,config.env,updater.json}`、程序 release 目录均须由 root 持有，应用账号无写权限。初始配置参考 `updater.example.json`，在应用现有环境文件中配置 `FUYAO_ADMIN_UPDATER_SOCKET=/run/fuyao-manager-updater/control.sock`。执行 `systemctl daemon-reload` 后，启用 `fuyao-manager-updater.service` 并重启 `fuyao-admin.service`。

只有 `fuyao-admin` Unix 组可以访问管理器 socket。管理器不监听 TCP，不提供通用命令接口，浏览器不能指定更新仓库。仓库及部署命令仅由运维调整。公开 Release 资产使用匿名访问；维护页可选配置或清除只读令牌以提高 GitHub API 配额。令牌以 0600 权限单独保存，不返回浏览器，不写审计。任务状态和令牌位于仅 root 可访问的 `/srv/fuyao-admin/update/`。

安装后核对两个服务及 `/api/v1/version`，并确认应用账号不能写安装目录或读取令牌。后续从“运行维护 → 平台更新”操作。运维核验完成前保留备份与上一程序；清理旧 release 时须保留外部主题的依赖引用。

前端清单及 Go 默认版本通过 `npm run version:set -- Y.M.P` 从根产品版本统一同步。修改年度标识和第二段前，继续遵循仓库的授权规则。

## 前后端分离更新

更新器以独立指针管理控制台：`/srv/fuyao-admin/ui/current` 指向某个 release 的 `frontend/dist`，`ui/previous` 保留上一份。服务的 `FUYAO_ADMIN_UI_DIR` 指向 `ui/current` 后，`update-frontend` 与 `rollback-frontend` 只原子改写指针，不执行命令、不重启服务；`update` 与 `rollback` 仍同时切换程序与控制台。状态中的 `frontend` 为 `null` 表示安装尚无指针（控制台随程序 release），此时需先完成一次完整更新并把 `FUYAO_ADMIN_UI_DIR` 改为 `ui/current`。控制台更新要求目标版本不低于当前控制台版本且提交不同；回滚要求上一份控制台 release 仍保留在 `releases/`。

### 更新 Caddy 程序

“组件更新”中的 Caddy 行可检查当前运行版本和 `caddyserver/caddy` 的 Linux 最新稳定版。管理员确认目标版本后将重启服务。平台的版本钉定同时阻止 Caddy 更新，自动更新开关只适用于 FuyaoManager。

首次接入由运维人员执行。`/usr/bin/caddy` 应解析到普通可执行文件 `<更新器根目录>/caddy/caddy`。该文件及其父目录须由 root 持有，组和其他用户无写权限。如果 `/usr/bin/caddy` 属于发行版软件包，使用包管理器的 diversion 或 alternatives 机制保留原安装。先备份原程序，保留权限复制到受管路径，再将原执行路径指向受管文件。选择维护窗口重启 `caddy.service`，确认其 MainPID 使用受管程序。systemd 单元须授予服务绑定所配置端口的权限。沿用 `/etc/caddy/Caddyfile` 完整配置和 `/run/caddy/admin.sock` 私有管理套接字。

点击「检查 Caddy 版本」，再点击「更新 Caddy」。更新器按已检查的 GitHub Release 核对压缩包 SHA-256。在 Caddy 配置部署共用锁内，更新器比对非标准模块，以服务账号校验并适配完整配置。旧程序保存在 `<更新器根目录>/caddy/caddy.previous`。原子替换并重启后，更新器检查运行中程序与生效配置。若自定义安装的模块或适配结果会变化，需由运维人员维护。重启失败时，在“任务与日志”中查看原任务的恢复结果。若需人工恢复，修复服务后点击「检查 Caddy 版本」，核验已恢复的目标版本或上一版。

### 装饰包更新

“平台更新”中的“装饰包”与 Caddy 并列。按[首次接入更新器](../deploy/fuyao-admin/README_ZH.md#首次接入更新器)同步升级应用与更新器，在 root 持有的 `updater.json` 中启用 `"decorations": true`，授予服务账号对 `<root>/decorations` 的只读权限。更新器沿用现有 Unix 套接字。固定平台版本后不能安装或回滚装饰包。应用自动更新不影响装饰包。

1. “检查装饰包更新”先核验当前装饰包及应用实际提供的资源，再匿名查询固定公开仓库 [skyrocketingHong/FuyaoDecorations](https://github.com/skyrocketingHong/FuyaoDecorations/releases)。更新器只接受最新的 `vY.M.P` 正式版，要求有且仅有一个匹配的 `fuyao-decorations-browser-Y.M.P.tgz`，且 GitHub API 提供 SHA-256 摘要。草稿、预发布版和 npm 归档均不可安装。
2. “安装装饰包”会显示已检查的目标版本。控制台允许安装更新的版本，首次独立安装也可选择与内置版相同的版本。确认后，更新器再次核对当前指针和目标版本的资产摘要。下载校验通过后，在暂存目录核对 `release.json` 中的版本和 `fuyao.decorations.browser/v1` 协议，再按清单逐文件核验 SHA-256。同版本目录内容冲突或校验失败时，停止切换。
3. 更新器原子切换 `current.json`，再通过本机应用读取 `/decorations/current.json`，逐一比对 `/decorations/versions/Y.M.P/` 下的 `index.js`、`runtime/index.js` 和 `style.css` 与已安装文件。待“任务与日志”显示“已完成并验证”后，刷新已打开的页面。浏览器加载所选装饰包失败时会使用内置资源。
4. “回滚装饰包”只切回记录中的上一装饰包。更新器重新核验文件和已记录的清单摘要。若上一装饰包为内置版，更新器会移除指针并确认应用对该指针返回 HTTP 404。服务保持运行。请保留旧版本目录，供已打开的页面和回滚使用。

切换后核验失败时，更新器尝试恢复并核验上一版。如果请求中断，先查看原任务的结果。若状态为“需要运维恢复核验”（`recovery_required`），检查目录属主、应用读取路径和实际返回的资源。必要时恢复目标版本或上一版，再点击“检查装饰包更新”核实原任务。恢复期间不要重复提交安装。

## 清理旧镜像与程序版本

平台管理员打开“服务器”，在“Docker 镜像”或“程序版本”中刷新清单。先核对名称、标识、大小和保护原因，再选中要删除的条目。每批最多 50 项。确认框列出本批完整标识，默认焦点位于取消按钮。删除后请核对每一项回执和磁盘可用量。镜像标称大小包含共享层，不能作为实际释放量。程序版本页另列本地备份的逻辑字节数，只统计备份目录内的常规文件，备份不能勾选删除。失败或连接中断时先刷新清单，按原标识核对上次清理，不自动重发。

更新器的[配置示例](../deploy/fuyao-admin/updater.example.json)默认关闭这两种清理能力。上线前备份现有配置、程序和回退指针，安装同版更新器，由运维在 root 持有的配置内设置 `storage`，重启独立更新器后重新读取清单。启用前核对主题来源和历史构建依赖。以下配置仅展示授权形式，按实际仓库替换。

```json
{
  "storage": {
    "releases": true,
    "dockerRepositories": ["registry.example.test/team/service"],
    "keepImages": ["registry.example.test/team/service:rollback"]
  }
}
```

- `dockerRepositories` 按 Docker 返回的仓库名完全匹配，不含标签，不支持通配符。空列表关闭镜像清理。`keepImages` 可填完整标签、镜像 ID 或仓库摘要。管理服务只访问更新器的固定能力。仅更新器经本机 Unix socket 查询 Docker Engine，禁止向管理服务授予 Docker socket 或通用 sudo。
- 镜像清理保护运行及停止容器的引用、未授权仓库、没有唯一标签的镜像、额外摘要、运维保留项和 Radar 的待部署、已受理及回滚镜像。管理 Radar 前先更新固定控制程序，首次迁移时将原回退镜像放入 `keepImages`。后续成功部署记录上一镜像。删除按完整镜像 ID 进行，不强制删除，不递归清理父镜像，不处理缓存、容器或卷。
- `releases` 仅允许处理更新器版本目录下符合 CI 身份的完整程序包。程序和控制台各自的当前与回退版本、主题登记及历史构建仍引用的目录受保护。非标准目录、缺少可信清单、包含异常链接或无法通过摘要校验的版本不可删除。更新、回滚或恢复待处理时不受理清理。程序包与站点发布、备份和日志分开管理。
- 删除前重新核对管理员会话、CSRF、清单强 ETag、整批对象及占用。更新器在 `update/cleanup-images.json` 和 `update/cleanup-releases.json` 分别保留最近一次清理回执。中断时可能只完成部分条目，未核实的条目显示“待核对”。撤销能力时恢复原配置并重启更新器。删除不可撤销，需要时从可信来源重新取得对应镜像或程序包。
