[English](./CADDY_INTEGRATION.md) | **简体中文**

# Caddy 站点与预览入口

平台通过运维配置的固定只读命令调用 Caddy 自己的 adapter，解析真实配置 JSON 后登记站点。同步只更新管理数据库，不修改网站目录、主题源或原 Caddy 规则。首次登记的站点归同步管理员所有，其他账号通过既有站点授权获得访问权限。公网 HTTPS 访问说明页作为一个网站展示。公网 IP 别名、私网管理台和控制子域不单独建站。

站点按静态、重定向、反向代理及其他配置分类，保留实际域名、监听、可识别的根目录和跳转目标。页面不会把组合配置重新渲染成简化模板。已从源配置移除的站点标为缺失，不自动删除其授权和历史。登记记录中的私有可见性和ready状态是平台元数据，实际监听与来源状态以Caddy快照为准。

平台首页区分平台管理和 Caddy 配置管理。平台可创建静态网站、跳转和反向代理入口，也可接管授权来源目录内的简单网站。保留复杂原规则的静态站可使用逐站登记的不可变模板。接管保存当前设置和网站身份，原流量、内容与发布指针继续有效。详见[网站入口自助管理](#网站入口自助管理)。

已登记源的配置页分别执行保存草稿、校验当前修订、部署及恢复已应用修订。强 ETag 防止旧页面覆盖，源文件摘要检测外部改动。压缩、缓存策略及基础响应头均为有限设置，按运维登记逐项开放；保留模式维护完整原规则及共享 snippet。HTTP 不接受任意 Caddyfile 文本、路径、上游地址或命令。应用失败恢复最后良好源并报告失败。原始配置、校验计划和 root 修订保存在应用账号不可访问的受保护目录，浏览器仅收到安全设置和历史元数据。

网站来源类型和工作区能力分别表达。已托管静态网站可选择平台内容及登记主题，选定主题后开放其参数、构建和隔离预览；重定向和代理保留 Caddy 管理界面。服务端与导航使用同一能力边界，不能只凭 Caddy 的 file_server 推断已登记主题。完整流程见[内容、站点与发布](./CONTENT_WORKSPACES_ZH.md)。

管理服务使用普通账号运行。只授权 root 所有、无调用参数的固定 helper；源配置控制使用独立安装、root 拥有的二进制，通过 stdin 接收受限 JSON，并以 caddy 用户执行校验和重载，不提供通用 shell。Caddy 管理接口使用受文件权限保护的 Unix socket。写入需要完整管理员会话、站点所有者及 CSRF，并在事务内重检。原配置文件和证书不通过 HTTP 暴露。`FUYAO_ADMIN_CADDY_MANAGEMENT_ENABLED` 独立启用已登记站点的源配置部署，主题发布开关可以继续关闭。

清单脱敏程序与源配置控制程序一并安装，快照 helper 只输出版本化安全清单，不把完整 Caddy JSON 交给应用账号。源配置托管部署撤销旧的任意片段写权限和通用应用 sudo 授权；主文件、源模板和控制二进制由 root 持有。应用修订时，重载前后均核对 Unix socket 中的实际运行配置；保留模式也会产生新 root 修订，仅比较源摘要不足以识别跨层提交失败。数据库提交在 Caddy 已生效后中断时，控制程序用前一修订、已应用的校验票据或回滚目标以及当前设置核对该次操作。在页面重试同一部署或指定修订的回滚，只补记已核验的结果。其他来源漂移或运行态不确定时停止后续变更，由运维核对。

预览地址为 `https://preview.manager.fuyaoskyrocket.ing/正式域名/原路径?lease=短期授权`；没有正式域名的主题站点使用其slug。预览是独立HTTPS源，管理会话Cookie不发送给它。受控外层页面将原始产物放入独立HTTPS端口的iframe，保留SvelteKit等框架的生产路径；不会替换产物JavaScript或改变正式发布base。后台Go端口与外部TLS端口通过运维偏移映射，避免占用站点发布监听。

关闭会取消在途签发、撤销授权、停止后端监听并释放分配。已有租约重载只重新授权同一有效实例，关闭后的wrapper返回410，不会自动创建新实例。Caddy在后端关闭时返回不可缓存的410；预览vhost跳过访问日志，默认日志过滤URI及请求头，避免租约和入口令牌落盘。

HTTPS管理会话和认证事务使用`__Host-` Cookie，Secure、HttpOnly、Path=/且无Domain，拒绝旧名和同名多Cookie。升级后已有用户需重新登录；通行密钥和账号不变。HTTP localhost 保持开发兼容。

平台API页面读取认证后的`GET /api/v1/openapi`，权威源为`contracts/openapi/openapi.yaml`。目录只显示契约声明，不推断未声明版本或权限。

## 源配置控制程序安装

在 `backend/` 为服务器架构构建 `./cmd/fuyao-caddy-control` 和 `./cmd/fuyao-caddy-inventory`。两个二进制由 root 安装至 `/usr/local/libexec/`，`deploy/fuyao-admin/` 的同名 wrapper 安装至 `/usr/local/sbin/`；应用账号不能替换文件或任何父目录。sudo 只授权零参数 `fuyao-caddy-control` 和 `fuyao-caddy-snapshot`，移除旧通用 apply 授权及应用对 Caddy 导入片段的写 ACL。安装 sudoers 前执行 `visudo -cf`。

逐站模板方式的每个站点对应 root 拥有的 `/etc/fuyao-caddy-control/sites/<sourceKey>.json`。使用清单中的确切 source key，不从域名猜测。登记包含 `siteKey`、`kind: static`、`staticRoot`、`masterFile`、`sourceFile`、`baseTemplate`、`masterTemplate`、`initialDigest`、`capabilities` 和 `preserve`。路径均由运维控制；静态目录必须实际存在，源文件、模板、主文件及父目录须由受信账号持有且不可被应用修改。

原样抽出完整 host 块，在主文件原位置改为导入受保护源文件的绝对路径，保留共享 snippet 和其他站点。不可变基础模板只替换已开放的 `__FUYAO_COMPRESSION__`、`__FUYAO_CACHE_CONTROL__`、`__FUYAO_SECURITY_HEADERS__` 槽位；`preserve` 保存各槽位原始片段，全部选择保留时须与原源文件逐字节一致。主模板仅替换唯一 `__FUYAO_SITE_SOURCE__`。切换前比较完整 adapter 配置，仅批准受保护配置文件新增的自动 hide 路径，其余任何差异均拒绝。

Caddy 账号需要读取和遍历在线源及校验工作文件，无需写权限；登记、模板和 `/var/lib/fuyao-caddy-control/` 不对应用账号开放。控制程序固定使用 `/run/caddy/admin.sock`，适配命令使用运行中 Caddy 的环境，避免丢失解析期秘密。完成上述校验后才启用独立源配置开关。主模板或其他导入配置发生变化会使已有校验计划失效，可能需要运维核对。

sudo helper 继承应用服务的文件系统 namespace。使用 `ProtectSystem=full` 时，只将 root 拥有的源目录纳入精确 `ReadWritePaths`，Unix 权限仍须拒绝应用账号直接写入；模板和二进制继续只读。root 终端成功不能代替服务上下文验证，须通过真实认证管理 API 执行部署闭环。

## 公网源登记

按[公网页面站点部署](../deploy/fuyao-admin/README_ZH.md#公网页面站点)安装内置资源并导入独立公网源。从 Caddy 安全清单选取监听 `:443`、文档根为 `/srv/fuyao-admin/static-page` 的 `manager.fuyaoskyrocket.ing` 静态路由的确切 source key。私网同域名入口由运维保留在独立源配置。

在 `backend/` 构建 `./cmd/fuyao-caddy-register`，安装后由 root 直接执行。应用账号不得运行该程序。将命令中的占位符替换为 Caddy 清单中的公网 source key。

```bash
fuyao-caddy-register --site-key '<public-https-source-key>'
fuyao-caddy-register --site-key '<public-https-source-key>' --apply
```

首条命令独立适配公网源，核对公网监听及 IP 别名，再比较抽取前后的完整配置。公网源必须通过确切路径导入，并包含自身的 `fuyao_manager_public_static` 片段。检查通过后再应用，程序校验完整配置、重载并写入 `kind: public_page` 的登记。随后在该站点的 Caddy 配置页接管，沿用现有草稿、校验、部署和回滚流程。公网策略只开放 HTTPS 压缩，精确资源路径、必要响应头和直接 HTTP 别名由模板固定。公网页面不接入主题产物发布，修改页面内容无需重载 Caddy。

## 网站入口自助管理

平台管理员兼站点所有者可以从「新建网站」选择静态网站、跳转或反向代理。新入口先处于停用状态。在站点的「Caddy 配置」填写域名或 IP、选择监听，并为跳转选择状态码与目标，或为反向代理选择上游服务。保存草稿、校验、部署后查看实际生效地址。取消「启用此入口」并部署可停止访问，站点数据和历史保留。恢复已有修订时可保留当前线上产物。监听绑定使用目标主机已有的地址，DNS、云安全组和公网映射分别由其管理方配置。

首次启用时由服务器安装方将独立的聚合文件创建为空文件，在主 Caddyfile 的顶层显式导入其绝对路径。例如使用 `import "/etc/caddy/fuyao-entrances/managed.caddy"`。主文件、聚合文件、策略和父目录由 root 持有，Caddy 账号可读。将下列示例复制到 `/etc/fuyao-caddy-control/entrances.json`，按主机实际部署修改，再以 caddy 服务账号校验整份配置并重载。

```json
{
  "masterFile": "/etc/caddy/Caddyfile",
  "sourceFile": "/etc/caddy/fuyao-entrances/managed.caddy",
  "domains": ["*.example.org", "192.0.2.10"],
  "listeners": [
    {"id": "public-https", "ip": "192.0.2.10", "port": 443, "protocol": "https"}
  ],
  "upstreams": {"blog": "http://127.0.0.1:8088"},
  "adoptionRoot": "/etc/caddy/fuyao-importable",
  "adoptStaticRoots": ["/srv/www"],
  "releasesRoot": "/srv/fuyao-admin/data/releases",
  "buildsRoot": "/srv/fuyao-admin/data/builds",
  "sourceUid": 1234,
  "allowedThemes": ["fuyao-homepage"],
  "allowStaticPackage": true
}
```

`sourceUid` 为管理服务真实用户的非零数值 UID。监听 IP 为 `*` 时沿用 Caddy 默认接口绑定；私有入口选专用地址。上游 ID 对应固定 HTTP 或 HTTPS 地址及端口。仅授权允许站点访问的服务。发布授权适用于此策略管理的静态站，主题 ID 与网站包发布分别授权。

管理服务沿用零参数 `fuyao-caddy-control` 和独立开关 `FUYAO_ADMIN_CADDY_MANAGEMENT_ENABLED`。在 systemd 的文件系统视图中精确放行聚合文件的目录；如启用已有网站接管，还需放行 `adoptionRoot`。Unix 所有权继续阻止应用账号写入，特权程序通过原子替换创建修订。主 Caddyfile、二进制和策略文件保持只读。

已有网站先同步到平台。在主配置直接按绝对路径导入、位于 `adoptionRoot` 且仅包含一个站点的文件，可以在网站详情完成接管。控制程序检查整份配置与运行态一致、所有域名和监听均已授权、类型为静态文件服务、固定跳转或命名上游之一。静态目录须位于批准的 `adoptStaticRoots`；配置应只包含该类型的基本指令及可选的明确绑定。首次接管保留现有站点 ID、来源字节和当前流量，不迁移网站内容。共享片段、内联主文件、通配导入、多站混合、自定义规则及管理入口沿用只读或已登记的有限设置。

`FUYAO_TEST_CADDY` 可指向用于隔离联调的 Caddy 二进制。Go 用例会建立短期回环端口和独立管理 socket，验证建站、接管、实际 HTTP 响应与回滚。
