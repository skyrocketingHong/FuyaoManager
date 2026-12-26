# fuyao-admin 服务器部署

[English](./README.md) | 简体中文

日常部署与升级使用[经过校验的 CI 应用包](../../docs/CI_UPDATES_ZH.md)，其中包含已编入 `manager-ui` 的管理台。单独发布的 `manager-ui-vY.M.P` 供自行构建前端的项目使用。

## 服务器目录布局

```text
/srv/fuyao-admin/
├── current -> releases/<commit-sha>     # 当前部署版本
├── releases/<commit-sha>/               # 程序：二进制 + 控制台 + 权威契约
│   ├── fuyao-admin                      # linux/amd64 二进制
│   ├── frontend/                        # 构建后的 React 控制台（vite dist）
│   └── contracts/                       # 管理 HTTP 与主题契约
├── ui/                                 # 控制台指针：current → 某个 release 的 frontend/dist，previous 保留上一份
├── decorations/                        # 可选，浏览器装饰包由 root 管理
│   ├── current.json                     # 使用内置版时没有此文件
│   └── versions/<Y.M.P>/                # 已核验的浏览器版本
├── themes/<theme-id>/<version>/         # 独立主题包、锁文件、site/ 和依赖
├── static-page/                         # 独立公网静态页，不含管理台 bundle
├── backups/                             # 受限访问的程序、数据库与配置备份
├── data/                                # 持久运行数据（绝不放在 releases/ 内）
│   ├── sites/                           # 按站点内容/配置树
│   ├── builds/                          # 构建任务工作区、快照、产物
│   ├── public-page/                     # 已发布的公网页面配置
│   └── releases/                        # 冻结发布目录 + 按站点 current 指针
└── etc/
    ├── db.env                           # FUYAO_ADMIN_DATABASE_URL（权限 600）
    ├── config.env                       # 其余环境变量（权限 600）
    └── updater.json                     # 由 root 持有的更新器配置
```

程序与数据分离：更换 `current` 不影响内容、发布与数据库。

## 拓扑（已部署：HTTPS 域名）

- 生产管理台位于 `https://manager.fuyaoskyrocket.ing`。管理 API 只监听回环（`127.0.0.1:8787`），由 Caddy 终止 TLS 并反向代理。
- **公网** vhost 提供平台内置公网页面和已发布的 `/page-settings.json`，只开放页面及其指定资源。同步 Caddy 后，公网 HTTPS 入口作为网站展示在平台首页。
- **私网** vhost（同域名，绑定私网地址）反向代理到回环监听；两个 vhost 共用该域名自动签发的证书。私网入口配置、Split DNS 与完整切换手册按约定为运维本地文件（不提交仓库），见随服务器运维资料保存的运行手册。
- 私有构建预览保留自己的绑定/端口/URL 规则（平台分配端口，默认 `20000-20100`）；管理域名不是它们的统一替代。
- 已发布站点由系统 Caddy 经平台受管片段 `/etc/caddy/fuyao-admin/fuyao-admin.caddy` 服务（由 `/etc/caddy/Caddyfile` import）。私有入口只绑定私网地址；公开入口绑定全部接口并以公网 IP 通告。
- 已登记源仅通过零参数 Caddy 控制程序和只读清单程序操作。服务账号授权见 [Caddy 源配置控制程序安装](../../docs/CADDY_INTEGRATION_ZH.md#源配置控制程序安装)。
- 通行密钥要求域名 RP（`FUYAO_ADMIN_RP_ID=manager.fuyaoskyrocket.ing`、HTTPS origins）；一次性 CLI 码是身份确认与恢复入口。

## 本目录文件

- `fuyao-admin.service` —— systemd 单元（低权限用户、cgroup 内存上限、2 GB 主机的 NODE_OPTIONS 堆调优）。
- `config.example.env` —— 公开的生产环境变量模板（HTTPS 域名拓扑）；私网绑定地址与预览 URL 由本地运维配置补充，升级时保留既有私网值。
- `fuyao-caddy-apply` —— 安装在 `/usr/local/sbin` 的运维控制校验+reload 脚本。
- `static-page/` —— 独立公网静态页（部署到独立目录，如 `/srv/fuyao-admin/static-page`，不属于管理台 bundle）。
- `caddy/manager.public.caddy.example` —— 公网静态站点模板。

## 低配服务器构建站点

构建执行器逐个运行主题构建。单个任务从领取开始默认限时 45 分钟，涵盖准备、编译和产物收集。需要更长时间时，在 `config.env` 中设置正数时长，例如 `FUYAO_ADMIN_BUILD_TIMEOUT=1h`。任务详情区分超时、服务停止和进程异常退出。服务重启打断构建后，待服务恢复再发起新构建。

## 从源码构建并手动部署

1. 备份数据库、当前程序和配置，记录当前指针。在构建机的仓库根目录执行以下命令。第一条命令会先构建并校验 `manager-ui`，再安装管理台依赖。
   ```bash
   npm run frontend:install
   manager_stage="$(mktemp -d "${TMPDIR:-/tmp}/fuyao-manager-release.XXXXXX")"
   mkdir -p "$manager_stage/frontend/dist" "$manager_stage/contracts" "$manager_stage/backend/album-indexer"
   CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go -C backend build -o "$manager_stage/fuyao-admin" ./cmd/fuyao-admin
   npm --prefix frontend run build
   cp -R frontend/dist/. "$manager_stage/frontend/dist/"
   cp package.json "$manager_stage/"
   cp backend/go.mod "$manager_stage/backend/"
   cp backend/album-indexer/{index.mjs,package.json,package-lock.json} "$manager_stage/backend/album-indexer/"
   npm --prefix "$manager_stage/backend/album-indexer" ci --omit=dev --ignore-scripts --no-bin-links --os=linux --cpu=x64 --libc=glibc
   cp -R contracts/. "$manager_stage/contracts/"
   cp -R deploy/fuyao-admin/static-page "$manager_stage/static-page"
   chmod 0755 "$manager_stage/fuyao-admin"
   ```
   任一步失败时停止打包，保持线上指针不变。验证结束后可删除该临时目录。
2. 将已登记的每个主题版本保存在 `/srv/fuyao-admin/themes/<theme-id>/<version>/`，包含主题自身源码、package.json、锁文件与已安装依赖；保留仍被站点引用的版本。依赖由服务用户安装，root 安装后须恢复属主。
3. 上传到全新的 `/srv/fuyao-admin/releases/<sha>/`，核对二进制摘要和执行权限；静态页放入独立 `static-page/`。复用旧配置时，将 `FUYAO_ADMIN_THEME_CONTRACTS` 指向新版本的 `contracts/theme`，不能保留拆分前的 `theme/contracts/theme`。
4. 停止管理服务后，在服务用户可进入的新 release 目录中，加载运维环境并以新二进制执行 `migrate`；再用显式 `--contracts` 和每个主题包的 `site/` 路径执行 `register-theme`。成功后再原子切换 `current` 并启动服务。不能先重启一个要求新迁移的程序，也不能从不可访问的 root 私有目录运行服务用户 CLI。
5. 合并独立入口配置后，以实际 Caddy 重载账号执行完整 adapt、validate，并核对已发布站点监听，再热重载。受管目录须授予该账号必要读取、遍历及默认继承 ACL，否则不可读的 import 通配符可能被静默忽略；仅 root 检查通过不足以证明服务能读取。公网 IPv4 经 NAT，不能作为本机 bind 地址；私网代理入口必须显式绑定。私网 DNS 和完整操作命令按运维本地手册执行。
6. 验证服务、可信 TLS、私网认证状态及公网隔离，再允许清理旧程序。清理前解除主题登记及历史工作区依赖链接；依赖锁和安装记录不一致时停止清理。站点、快照和业务发布保留在 `data/` 中。

2026-11-12 已切换至应用提交 `dc0a4ad`，迁移版本为 0012，旧程序目录已清理；实际验证及尚未完成的人工验收见路线图 M5。

回滚至仍由主题处理相册的版本前，先等待相册队列处理完毕。旧版仍是回滚选项时，可保留服务环境中的原相册处理主题设置。

回滚：若旧程序目录已清理，先从受限备份归档恢复，再成套恢复对应程序指针、环境和入口配置。数据库不会随指针自动降级；回退前检查迁移与认证语义兼容性，失败时恢复最后良好配置，不反复重启错误版本。

## 公网页面站点

首装或升级时，配合新版应用安装 `static-page/` 文件和公网 Caddy 模板。将公网配置保存为旧版生成目录之外的独立 root 文件，并在主 Caddyfile 中按确切绝对路径导入。由通配导入升级时，确保原公网文件只加载一次，并保留其他虚拟主机的导入。以 Caddy 服务账号完成校验和重载。

创建由 `fuyao-admin` 持有的专用发布目录。为 `caddy` 用户授予数据目录的遍历权限，以及发布目录的读取和遍历权限。

```bash
sudo install -d -o fuyao-admin -g fuyao-admin -m 0750 /srv/fuyao-admin/data/public-page
sudo setfacl -m u:caddy:--x /srv/fuyao-admin/data
sudo setfacl -m u:caddy:r-x /srv/fuyao-admin/data/public-page
```

在 `/srv/fuyao-admin/etc/config.env` 中设置 `FUYAO_ADMIN_PUBLIC_PAGE_DIR=/srv/fuyao-admin/data/public-page`，重启管理服务。在平台首页同步 Caddy，打开对应站点的“公网页面”，即可发布标题、提示语、模板、配色和背景。管理服务以 `0644` 权限原子替换 `page-settings.json`。首次发布前，Caddy 使用内置默认内容和已有的 `appearance.css`。升级时保留发布目录。

同一站点的 Caddy 配置按[公网源登记流程](../../docs/CADDY_INTEGRATION_ZH.md#公网源登记)接管。发布后，从外部网络确认 `/page-settings.json` 返回已保存内容，`/api/`、`/assets/` 和预览路径返回 404，再从私网核对同一域名仍能打开管理台。

## Apple Watch 挑战雷达

[Radar 独立仓库](https://github.com/skyrocketingHong/AppleWatchChallengeRadar)维护 Rust 程序、Dockerfile、Compose 清单和采集配置。管理台的「Apple Watch 挑战雷达」页显示容器和部署状态、近期运行及操作日志，以及六个已发布日历文件。

1. 在 Manager 主机安装 Docker Engine、Compose 插件和 Python 3。由 root 将 Radar 的仅镜像版 `compose.yaml` 放入 `/srv/apple-watch-challenge-radar/`，将生产配置放入同级 `config/`。部署目录和清单由 root 持有。容器以 UID 10001 读取挂载配置，并写入 `/var/lib/apple-watch-challenge-radar` 及 `/var/www/apple-watch-challenges`。保留 Caddy 读取日历的权限。通知凭据留在挂载配置中，访问仅授予 root 和容器身份。
2. 将 `fuyao-radar-control` 安装为 root 持有的 `/usr/local/sbin/fuyao-radar-control`（0755），将 `fuyao-radar-operation@.service` 安装到 `/etc/systemd/system/`（0644）。用 `visudo -cf` 校验 `fuyao-radar.sudoers` 后，将其安装为 root 持有的 `/etc/sudoers.d/fuyao-radar`（0440）。执行 `systemctl daemon-reload`。sudo 规则只授权零参数控制程序。
3. 针对服务器架构构建已验证的 Radar 提交，将镜像加载到主机 Docker，标签使用 `apple-watch-challenge-radar:<完整提交号>`，OCI 标签 `org.opencontainers.image.revision` 必须与之匹配。通过原子重命名将完整镜像标签写入 `/srv/apple-watch-challenge-radar/staged-image`。管理台提交固定动作，控制程序使用暂存镜像，禁用 Docker 拉取和构建。
4. 从 Python 迁移时，先停用旧定时器并等待旧服务退出，再备份 SQLite 目录和发布日历，之后才调整属主和启动容器。两个调度器不得同时运行。设置 `FUYAO_ADMIN_RADAR_ENABLED=true` 并重启 Manager。管理员可在暂存镜像显示后点击「部署」，运维也可通过固定控制程序提交同一动作。
5. 检查操作结果、容器健康状态、近期日志及既有日历公开地址。日历预览为只读，每文件上限 2 MiB。运行日志来自当前容器，部署日志来自 root 持有的独立文件，保留四类操作的近期记录，最多 256 KiB。每次最多抓取 500 行并保留最多 64 KiB。

镜像切换失败时，控制程序尝试恢复上一份本地镜像和容器运行状态。验收前保留上一镜像。若需恢复 Python 调度，先停止容器，再按备份恢复数据并启用旧定时器。Manager 程序及管理台指针可独立回退。

## 运维

```bash
systemctl status fuyao-admin          # 状态
journalctl -u fuyao-admin -f          # 日志
systemctl restart fuyao-admin         # 重启（构建执行器会恢复中断任务）
fuyao-admin login-code --username fuyao   # 身份确认/恢复码（在服务器执行）
fuyao-admin revoke-sessions --username fuyao
```

## 装饰模块独立更新

“平台更新”（`/updates`）中的“装饰包”与 Caddy 并列。平台管理员可以在这里检查、安装和回滚控制台装饰包。浏览器会把这些文件作为受信任的同源代码执行，须与站点上传文件及其他用户可写数据分开存放。

### 首次接入更新器

1. 备份应用、更新器、配置和已有的装饰指针及版本目录。同步升级后端、控制台和独立更新器 `fuyao-manager-updater`。[更新器配置](./updater.example.json)中的 `root` 指定安装根目录，以下示例使用 `/srv/fuyao-admin`。
2. 由 root 预建 `<root>/decorations` 和 `<root>/decorations/versions`，权限均为 `0755`。安装根目录、这两个目录及已有装饰包文件都须由 root 持有，组和其他用户无写权限。接管已有目录前先核对属主和内容，避免使用符号链接或带硬链接的文件。

   ```sh
   install -d -o root -g root -m 0755 /srv/fuyao-admin/decorations /srv/fuyao-admin/decorations/versions
   ```

3. 在 root 持有的 `<root>/etc/updater.json` 中将顶层字段设为 `"decorations": true`，默认值为 `false`。在[应用环境配置](./config.example.env)中将 `FUYAO_ADMIN_DECORATIONS_DIR` 指向同一个 `<root>/decorations`，服务账号只读。沿用现有更新器 Unix 套接字。

   ```dotenv
   FUYAO_ADMIN_DECORATIONS_DIR=/srv/fuyao-admin/decorations
   FUYAO_ADMIN_UPDATER_SOCKET=/run/fuyao-manager-updater/control.sock
   ```

4. 重启 `fuyao-manager-updater.service` 和 `fuyao-admin.service` 使配置生效。确认“装饰包”显示运行版本或“内置版”。如提示尚未接入，检查更新器版本、配置、目录权限和套接字。

### 安装与回滚

点击“检查装饰包更新”。更新器查询 [skyrocketingHong/FuyaoDecorations](https://github.com/skyrocketingHong/FuyaoDecorations/releases) 最新的 `vY.M.P` 正式版。核对运行版本和目标版本，确认“安装装饰包”或“回滚装饰包”。在“任务与日志”中查看原任务的核验结果，切换成功后刷新已打开的页面。后续切换无需重建控制台或重启服务。

保留旧版本目录供回滚和已打开的页面使用。首次从内置版安装后，可回滚到内置版。归档格式、指针核验和故障处理见[装饰包更新](../../docs/CI_UPDATES_ZH.md#装饰包更新)。
