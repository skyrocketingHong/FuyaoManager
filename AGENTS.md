# AGENTS.md

按下列主题先读[专项约定](agent-guides/topics.md)相关二级节，含调用方、测试和构包。涉及认证、权限或服务部署时同时核对根文件安全边界及专项文档的 Caddy、站点、备份、更新与独立服务调度要求，禁止向服务账号授予 Docker socket 或通用 sudo。
- 内容存储、迁移、文章、相册、主题注册和构建
- Caddy、入口、发布、升级、备份和恢复

FuyaoManager 项目约定。

## 专项规则

- 前端开发、页面验证、测试替身及涉及导航、布局、内容来源和发布界面的任务，先读[前端与测试](agent-guides/前端与测试.md)对应章节。测试必须核验进程退出码和用例结果。
- 认证、构建、部署、恢复及升级须先核对目标环境配置、授权、备份和回退路径。私有环境不沿用示例参数。

## 1. 维护原则

- 以源码和验证证据为准，提交说明使用英文 Conventional Commits。

## 2. 仓库定位

- 本仓库是管理平台 FuyaoManager：Go 后端（`backend/`）、React + antd 管理台（`frontend/`）、权威契约（`contracts/openapi`、`contracts/theme`）、部署模板（`deploy/fuyao-admin`）。
- 主题是外部项目（第一个主题是 FuyaoHomepage，主题 ID `fuyao-homepage`）。本仓库在没有主题检出时必须能安装、构建、测试和启动；未登记主题时显示真实空状态。
- 拆分来源与提交映射见 `docs/SOURCE_MIGRATION.md`。

## 3. 工程工作流

- 结构优先：按实际路由与功能归属组织代码；目录概览保留在 README，不单独维护结构文档或迭代台账。

- 产品版本权威源为根 `package.json`，通过 `npm run version:set -- Y.M.P` 同步前端清单和 Go 默认版本；仍遵循年度及第二段的确认规则。CI 运行号和尝试次数是独立构建标识。

- Commit：英文 Conventional Commits；发布提交固定 `chore(release): <营销版本>`。提交后默认不 push，由用户手动推送。
- 完成功能提交时一并纳入调用方使用的词典键、契约、生成类型和共享函数。多人同时修改共享文件时按变更块纳入依赖，以仅含待提交文件的检出验证前后端。
- 暂存前核对归属：不混入无关文件、运行数据、密钥或 `data/`、`.fuyao/` 内容。
- 验证日志必须捕获被测命令自身退出码（如 `(cmd > out 2>&1); rc=$?`），不得用管道后续命令的退出状态代替；预期失败用例记录真实非零退出码。

## 4. 契约约束

- `contracts/openapi/openapi.yaml` 是管理 HTTP 接口权威；新增或修改路由必须同次更新 `internal/httpapi/server` 的 `RouteSpec` 表与该文件并重新生成类型（`api:generate`），`TestRouteContractCoverage` 强制一致。
- HTTP 路由登记按领域归入 `internal/httpapi/server/routes_*.go` 或已有领域登记函数，由 `server/routes.go` 的 `Routes()` 统一组装供路由器及契约测试消费。各定义显式保留会话、CSRF 和业务准入链。
- OpenAPI 3.2.1 使用 JSON Schema 2020-12。可空引用用 `oneOf` 加 `type: 'null'` 分支，其他可空类型用 `type: [string, 'null']` 等联合类型。禁止 `nullable`。
- `contracts/theme/` 是主题构建契约唯一权威（manifest / build-input / release 三份 JSON Schema，draft 2020-12，公开安全 fixtures，双语 README）。修改任一 schema 必须同次更新 fixtures、`internal/themecontract` 与 `internal/cli` 测试，并同步主题仓的契约副本（由 FuyaoHomepage 的同步工具消费）。
- 枚举单一事实源是 `manifest.schema.json`；受信适配器仅 `node22-sveltekit-static`；主题清单不得引用任意命令、脚本或 Git 主题源。
- 契约版本与主题版本分别表达；协议标识（`fuyao.theme.*`）与首主题 ID 不随平台改名变化。

## 5. 后端约定

- Go module：`github.com/skyrocketingHong/FuyaoManager/backend`；CLI 二进制名保持 `fuyao-admin`，环境变量前缀保持 `FUYAO_ADMIN_`（兼容既有部署）。
- 运行数据默认位于 `<repo>/data/`（builds / sites / releases），部署经 `FUYAO_ADMIN_*` 显式指向持久目录；不得把运行数据写入主题源码树。
- 发布/回滚在逐站发布锁内以 `sites.current_release_id` 为权威；失败任务绝不删除他人目录；失败发布可重试。
- 静态产物清理默认保留历史。明确选择永久删除时可清除终态构建或历史发布记录及其独有文件；发布记录仍引用构建时须先处理该引用。整批先在逐站发布锁内校验和标记，再删除对应目录。保护当前发布、实际边缘指针、活动预览及等待或正在发布的自动部署构建。失败用同一批 ID 重试，已删除历史不得指向后来复用的目录。
- 账号生命周期和站点所有者写入经 `AccountLifecycleLockKey` 序列化；生命周期事务先处理凭据关联行，再更新用户。凭据签发须锁定并复核有效状态，重新启用前再次撤销关联会话和码，覆盖停用窗口内的迟到签发；测试使用可观察的数据库阻塞条件安排并发，不靠固定 sleep 判断锁已取得。
- 平台角色与站点角色分开授权。管理接口要求完整管理员会话，写事务重检调用者；账号成功审计与变更同事务提交。日志仅记录白名单元数据，不记录验证码、Cookie、CSRF、正文或原始查询，取消的只读请求不伪装为失败操作。
- 通行密钥登录必须在会话 INSERT 时重新锁定并核对该次验证的实际凭据，不能退回只检查账号 active 的普通签发路径。撤销流程先等待已有会话绑定事务，再删除凭据并以新语句快照撤销登录产物。
- 明文 HTTP 拓扑下 Cookie 绝不带 `Secure`；受信主机必须显式列入 `FUYAO_ADMIN_TRUSTED_HOSTS`。

## 6. 测试与联调

- 集成测试仅允许数据库 `fuyao_mvp_test`（`FUYAO_ADMIN_TEST_DSN` 或 `<repo>/.fuyao/cms-mvp/postgres-test.json` 描述符）。
- 升级路径测试对旧 schema 只用裸 SQL 播种（参照 `upgrade_test.go`）；store 层编译期绑定当前 schema 列，不得在旧版本 schema 上调用 store 方法。

- 单仓测试不依赖主题检出：内置 fixture 主题（`backend/internal/httpapi/testdata/theme`，ID `manager-test-theme`）覆盖目录/选择/登记/发布/恢复面。
- 六个真实构建测试经 `FUYAO_TEST_THEME_ROOT=<FuyaoHomepage>/site` 启用（需该检出已安装依赖）；未设置时显式跳过。CI 的外部主题联调作业手动触发（`workflow_dispatch`）。
- 本地联调使用独立端口、测试数据与进程；不停止用户已有服务，不使用宽泛 pkill。
- 测试替身可用，但构建/预览/发布闭环至少一次真实主题构建，不以假产物代替。

## 7. 前端与构建

- 管理台、前端测试与内容编辑按前端附录实施。涉及构建时同时核对后端和前端的数据来源与冻结规则。

- 构建冻结其入队时的内容来源映射，将配置和所选数据复制到任务私有目录；主题prepare只能修改副本。预览和发布读取冻结媒体，不能回退到可变live目录。站点site.yaml与主题参数分别存储，保留未建模的既有YAML字段。

## 9. 协作分工

- 每阶段通过必要验证后按范围建立英文 Conventional Commit，默认不推送。交付列明实际改动、验证命令与退出码、提交、未验项和适用的临时服务入口。

撤回或改排本地提交前先核对远端（`git ls-remote origin` 或 `origin/main` 的 reflog）：用户可能已手动推送。已推送的历史不改写，推送后的修订接到远端之后。可交付小修按补丁版本交付，其他变更按版本规则判断。

## 版本号与升级规则
Verify baseline, batch & repo exceptions. Explicit target wins. Unpadded decimal Y.M.P. New Y=(target year+1)%100. Existing Y changes only by explicit annual/target request. Annual +1 resets M,P. Judge maturity, cumulative unreleased behavior, architecture/data compatibility, impact, risk & checks, never counts/labels.
M: present reviewable changes, old/new, basis & impact. Ask unless preapproved. Only with approval M+1,P=0. Pending: continue authorized work without bump or patch substitution. Small deliverable fix: auto P+1. Highest bump once/batch, higher fields unchanged, 9→10. No bumps for builds, retries, commits or non-product changes.
Sync manifests/locks via canonical tools. Flag conflicting automation, never bypass approval. Keep build counters/trains, versionCode, protocol/API, content and dependency versions independent. Align new release titles/commits/logs and tags. Display may omit only zero P. Preserve history. Report before/after or unchanged, authority/rationale & verification.

Public-safe rules only: relative paths, sanitized examples. Keep personal settings, credentials, device IDs, internal endpoints and ops notes out. Check diff and references before commit. Preserve safety checks.
