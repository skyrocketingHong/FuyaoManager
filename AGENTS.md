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

- 根 `package.json` 统一维护 `version`、`buildTrain`、`build` 和 Beta 期间的正式序号 `betaFrom`。离线用 `npm run version:show` 核对基线，每批开发仅执行一次 `npm run build:bump`，发布用 `npm run version:set -- Y.M.P`。均由 `scripts/set-version.mjs` 派生 `frontend/package.json` 和 `backend/internal/buildinfo/version.go`，漂移时用 `npm run version:sync` 恢复。提交、构包前用 `npm run version:check` 核对，验证前后端、`/api/v1/version` 和 `release.json` 的版本及 Build Number。CI 运行号与重试次数仅用于来源核验和回退定位。详见[构建与更新](docs/CI_UPDATES_ZH.md)。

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

- 共享 UI 组件源码统一维护在 `packages/fuyao-web-ui`（独立包 `fuyao-web-ui`），FuyaoManager `frontend` 与机器人平台均经各自 `vendor/` 中的版本化 tgz 消费。通用组件修改只改包内 `src`；改后运行 `npm run ui:sync -- --bump` 升补丁并同步 tgz（传入 `--platform <检出>` 同时写机器人平台 `vendor/`），提交前运行 `npm run ui:check` 核对源码与 `frontend/vendor` 产物一致。消费方不手改转发 shim。

- 管理台、前端测试与内容编辑按前端附录实施。涉及构建时同时核对后端和前端的数据来源与冻结规则。

- 构建冻结其入队时的内容来源映射，将配置和所选数据复制到任务私有目录；主题prepare只能修改副本。预览和发布读取冻结媒体，不能回退到可变live目录。站点site.yaml与主题参数分别存储，保留未建模的既有YAML字段。

## 9. 协作分工

- 每阶段通过必要验证后按范围建立英文 Conventional Commit，默认不推送。交付列明实际改动、验证命令与退出码、提交、未验项和适用的临时服务入口。

撤回或改排本地提交前先核对远端（`git ls-remote origin` 或 `origin/main` 的 reflog）：用户可能已手动推送。已推送的历史不改写，推送后的修订接到远端之后。

## 版本号与升级规则
- 核对最近正式发布、当前批次、指定目标、冻结与项目特例。声明公开 API，按 [SemVer 2.0.0](https://semver.org/) 校验 `Y.M.P[-预发布][+元数据]`，首段改用年度，首个稳定版确立公开 API。沿用传统 SemVer 的项目以 0.y.z 为初期开发，1.0.0 确立公开 API。新建或获准换年按目标发布日期取 Y，1–5 月取当年末两位，6–12 月取次年末两位。既有 Y 仅明确换年或指定目标才改，换年清零 M、P。破坏兼容须说明影响与迁移方案，确认新年度或保持兼容，不得降作 M/P。
- 三段非负十进制，不补零、不进位。后缀由非空标识以点分隔，仅含 ASCII 字母、数字、连字符，纯数字预发布段禁前导零。三段逐项按数值比较，同版本预发布低于正式，预发布逐段比较，数字按值且低于非数字，其余按 ASCII，同前缀段多者高，忽略元数据。仅无后缀的展示值逐级省略末尾零段，至少保留 Y。已发布内容不可覆盖。
- 按成熟度、累计未发布行为变化、架构与数据兼容性、影响、风险及验证定级，不按数量或标签。每批只升最高一级一次。兼容新增或弃用公开功能升 M，重大内部改进可提议升 M。先给可审查变更、前后版本、依据与影响，获准才 M+1、P 清零。已授权不重问，待批继续授权工作，保持原版，禁改升 P。仅兼容修复在发版或获准升版时自动 P+1。提交、构建、重试及非产品改动不触发升版。
- 发布后未要求发版或升版，修复、开发及提交只推进适用的构建编号。上次正式 Build Train T、序号 r，后续第 k 批（从 1 起，同批只计一次）n=r+k−1。Beta 的 Build Number 拼接 T、标记 9、n。正式版去标记，升 P 沿用 T 和 n（至少 r+1），升 M 字母递增（Z 后 AA），换年数字加一并回到 A，升 M 或换年序号为 n−r+1（至少 1）。
- 按渠道识别标记，不凭数字含 9 判断。Beta 用独立包名后缀 `.beta` 和应用名后缀 ` Beta`，仅替换 Debug 对外名称，保留调试能力、诊断与签名隔离。末版 Beta 和正式版使用同一份业务源码，正式版关闭调试。Android versionCode 后缀对应构建号数字部分（含 Beta 标记 9），同包递增，跨包不强求递增。
- 用项目权威工具同步清单、锁与派生文件，核对新发布标题、日志、提交与标签。项目特例优先，自动化冲突先说明。协议、API、数据、内容与依赖版本独立。交代前后版本或未改、依据与验证。

Public-safe rules only: relative paths, sanitized examples. Keep personal settings, credentials, device IDs, internal endpoints and ops notes out. Check diff and references before commit. Preserve safety checks.
