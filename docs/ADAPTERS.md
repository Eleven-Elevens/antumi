# 自定义智能体接入（Adapter Manifest）

Antumi 之外的智能体如何接进来：一个公共协议、一份清单（manifest）、可选的桥进程。
思路类似物联网中台——Antumi 是中台，定义接入协议；接入方按协议写清单和（需要时的）转换器，
不改 Antumi 一行代码。

树内新增 agent 的做法见 [ADDING-AN-AGENT.md](ADDING-AN-AGENT.md)；本文讲的是**树外**接入：
第三方不 fork、不改库，只投放文件。

## 架构

```
┌────────────────────────── Antumi core（中台）──────────────────────────┐
│  会话/任务/审批/持久化                                                   │
│    │                                                                    │
│    ├─ connector adapter（通用）                                          │
│    │    ├─ 读 ~/.antumi/adapters/*/manifest.json（zod 校验）             │
│    │    ├─ 起 command.argv 里的进程（argv 数组，永不走 shell）             │
│    │    └─ AcpDriver 按标准 ACP 对话                                     │
│    │         │ stdio JSON-RPC                                           │
│    │         ▼                                                          │
│    │    [可选] 桥进程（bridge）：私有协议 ⇆ ACP 翻译                       │
│    │         │ 私有协议（WebSocket / HTTP / 本地 IPC / 屏幕…）             │
│    │         ▼                                                          │
│    │    第三方智能体本体                                                  │
└─────────────────────────────────────────────────────────────────────────┘
```

两档接入，由轻到重：

| 档 | 适用 | 接入方要写什么 |
|---|---|---|
| **Tier 1 零代码** | 智能体原生说 ACP（Agent Client Protocol，stdio JSON-RPC） | 一份 `manifest.json`（+ 图标） |
| **Tier 2 桥接** | 智能体说私有协议 | 一份 manifest + 一个桥进程（任意语言，把私有协议翻成 ACP） |

完整插件（把 core 的适配器接口开放到树外）**不做**：接口太宽、等于把任意代码放进 core，
违背「core 只加窄扩展点」的原则。桥进程已经覆盖私有协议的需求——豆包和小浣熊就是这么接的。

## 安装位置

每个接入一个文件夹，放进用户的适配器目录即可被识别（每次环境检查时扫描）。设置 → 外部智能体
列表头部的「添加接入…」有两种加法：

- **直接接入智能体**：填名称、id 与 ACP 启动命令（argv 数组，不走 shell），可附图标（PNG 或 SVG，
  ≤256 KiB，存为 manifest 旁的 `icon.png` / `icon.svg`），Antumi 写一份最小 manifest 到
  `~/.antumi/adapters/<id>/`（`connectors.create`），随后刷新环境，不用重启。
- **导入已有接入文件夹**：选一个含 `manifest.json` 的文件夹（`connectors.install`），校验后整
  文件夹复制过去，图标与桥脚本一起带过来。

```
~/.antumi/adapters/
└─ myagent/
   ├─ manifest.json      必须
   ├─ icon.png           可选，manifest 的 icon 字段指向它
   └─ myagent-bridge.mjs 可选，manifest 的 command.argv 引用它（Tier 2）
```

manifest 里 `argv` 的解析规则：看着像路径的项（含路径分隔符、以 `.` 开头或绝对路径）按 manifest
所在文件夹解析——桥脚本就放在 manifest 旁边；纯名字（如 `node`、`doubao`、`acp`）按 PATH 解析。

## manifest 字段

schema 的权威定义在 `packages/protocol/src/adapter-manifest.ts`（zod），这里是人读的版本。
`protocol` 必须是 `antumi-adapter/1`，其他版本整体拒绝、不做半读。

| 字段 | 必填 | 说明 |
|---|---|---|
| `protocol` | ✓ | 固定 `antumi-adapter/1` |
| `id` | ✓ | 实例 id，kebab-case，2–40 字符，全目录唯一；会话的 backend 记的就是这个 id |
| `label` / `shortLabel` | ✓ / – | 界面名；shortLabel 给只放得下几个字的位置 |
| `cli` | ✓ | 用户自己敲的命令（登录、刷新凭据用），显示在环境说明里 |
| `setup` | – | `account`（默认）/ `provider` / `first-use`：凭据从哪来 |
| `command` | ✓ | Antumi 为会话启动什么：`{ argv: [...], env?: {...}, unsetEnv?: [...] }` |
| `modes` | – | Antumi 通用权限模式（ask/acceptEdits/plan/auto/readOnly/bypass）里它有哪些，各配用户认识的文案 |
| `modeValues` | – | Antumi 模式 → 接入方 ACP 会话模式 id 的映射（`{ ask: "default", ... }`）；没写的模式启动与切换时都不发模式变更，沿用智能体自己的默认模式 |
| `startModes` / `defaultStartMode` | – | 新会话能 started 的模式；必须都在 `modes` 里 |
| `capabilities` | – | 见下；**不写就是最保守的一档** |
| `environment` | ✓ | `{ role, install, signIn, verifyNativeModels? }`：设置页和安装流程给用户看的三段话 |
| `usageWhere` | – | 额度在哪看（用它自己产品的说法） |
| `icon` | – | manifest 同目录下的 png/svg 文件名（不允许路径分隔符） |
| `detect` | – | `{ commands: [...] }`：除 `cli` 外还能表明「装了」的可执行名 |
| `proxyPolicy` | – | `noProxy`：国内服务在系统代理下反而连不通时声明 |
| `translations.en` | – | 英文文案（label/shortLabel/modes/environment/usageWhere） |

`capabilities` 全部默认关闭（`userMcp` 默认开），按声明放开：
`readOnly`、`unattended`、`bypass`、`autoMode`、`pathMentions`、`optionsWhileBusy`、`skills`、
`userMcp`、`accounts`、`keepsOwnMemory`、`modelProviders`（wire 数组）。

描述符里更深的能力（多账号站点、签到、额度、插件市场…）**不开放**给 manifest——那些是
内置 agent 与上游共同演进的部分，树外接入用不到也不该假装支持。

## 桥进程契约（Tier 2）

桥是一个普通进程：Antumi 按 manifest 的 `command.argv` 起它，跟它说话就像跟一个 ACP
智能体说话——**stdio 上的 JSON-RPC，主体就是 ACP**：

- 标准方法：`initialize`、`session/new`、`session/load`、`session/prompt`、
  `session/cancel`、`session/update`（流式帧）、`session/request_permission`（审批）。
- Antumi 扩展走命名空间方法，握手时协商：现有例子是 `antumi/list_models`
  （豆包桥补模型目录，数据来自 `doubao model list`）。
- 私有细节（思考档位、权限模式映射）放 `_meta`，小浣熊桥是现成例子。
- 版本：桥在 `initialize` 应答里报自己说的协议版本；对不上就清晰报错，不猜。

开箱即用的双协议桥接模板在 `templates/connector/`：包含 `bridge.mjs`（已写好 `toAgent` /
`fromAgent` 两个转换函数）、一个用私有协议说话的演示智能体 `private-agent.mjs` 与
`manifest.json`，复制过去就能跑通「桥接回声」，接真实智能体时只改那两个转换函数。
更复杂的现成桥见 `packages/core/bridges/doubao-acp-wrap.mjs`（121 行，薄）和
`packages/core/bridges/box-agent-acp-wrap.mjs`（404 行，厚）。任意语言都行，
Antumi 只管 spawn 和管道。

**桥是第三方代码，以用户权限运行**——和装任何 CLI 一样。所以接入默认关闭、用户显式启用。

## 身份与实例

`AgentKind` 是编译期封闭的联合类型（desktop/mobile/harmony 大量按 kind 分支），不为树外
接入打开。connector 是一个内置 kind，**manifest 实例用 backend 机制承载**：

- 会话记 `agent: 'connector'`，`backend: <manifest id>`——backend 本来就是自由字符串
  （antigravity 用它区分 managed-acp / agy-cli）；会话对象带出最新 stage 的 `backend`。
- connector adapter 的 `command(launch)` 按 `launch.backend` 找 manifest，起它的 command；
  manifest 缺失时由 `launch.prepare` 以可读错误拒绝启动。
- 设置 → 外部智能体里，自定义智能体一行列出已装的 manifest（图标、label、id）与未能加载的
  文件夹；齿轮里的「运行后端」在 `auto` 与各 manifest 之间选择（`ChatSettings.agentBackends`）。
  `auto` 取文件夹名字序的第一个 manifest；选中的 manifest 被删后回落到 `auto`。
- 一个 manifest 一个实例；卸载 = 删文件夹。
- core 把扫描结果放进 `system.environment` 的 `connectors`（id、label、labelEn、
  shortLabel、shortLabelEn、图标 data URL 与整份 `manifest`）与 `connectorProblems`；core、
  desktop 与 mobile 都把当前 active 的 manifest 通过 `setConnectorManifests` 交给
  `agentDescriptor('connector')`，于是 manifest 的 `capabilities`、`startModes`、
  `defaultStartMode`、`modes` 文案、`setup`、`cli`、`environment`（role/install/signIn）、
  `usageWhere`、`proxyPolicy` 都参加各处的权限、能力、文案与代理判断；desktop/mobile 据此
  显示动态标签与图标（会话行、选择器、回合头、设置页）。`detect` 通过 manifest 的 `cli`
  与 `detect.commands` 判断接入本体是否已安装。

## 收录目录与模板

- **收录目录**：`community/adapters/index.json`（`AdapterIndex` schema），按 PR 提交条目，
  见 `community/adapters/README.md`。Antumi 不会自动安装任何接入。
- **模板**：`templates/connector/`——最小 manifest + 桥进程骨架 `bridge.mjs` + 使用说明，
  复制到 `~/.antumi/adapters/<id>/` 改 `manifest.json` 即可。

## 版本化

- `protocol` 字段是总闸：版本不合，整份 manifest 拒绝并说清哪里不合。
- 版本内只加**可选**字段（仓库既有规矩：加可选字段是安全的）。
- 破坏性改动升 `antumi-adapter/2`，新旧共存一个过渡期。

## 安全边界

- argv 数组 + `--` 分隔 prompt，永不走 shell（仓库铁律，桥也一样）。
- 密钥不进 manifest：env 字段放的是非敏感配置，凭据走各智能体自己的登录。
- 桥和智能体只能拿到本会话的 stage 目录；core 的 token 不经它们的手。
- 审批走标准 ACP `session/request_permission`，映射到 Antumi 的审批 UI；
  manifest 没声明交互审批能力的（capabilities 全默认），强制 ask 档。
- 安装页写明：启用一个接入 = 以你的权限运行第三方程序。

## 实施状态

- **Phase 1（已完成）**：manifest zod schema + 解析 + 单测（豆包/小浣熊按外部接法反向验证
  schema 表达力）+ 本文档。schema 在 `packages/protocol/src/adapter-manifest.ts`。
- **Phase 2（已完成）**：adapters 目录扫描加载器
  （`packages/core/src/agents/connector/manifest-loader.ts`，含单测）；`connector` kind 与
  通用描述符（`packages/protocol/src/agents/connector.ts`）；通用 adapter
  （`packages/core/src/agents/connector/connector-adapter.ts`）：command 按 manifest 解析
  argv（像路径的项按 manifest 所在文件夹解析），manifest 缺失时由 launch.prepare 以可读
  错误拒绝启动，模式按 manifest 收窄（permissionModesFor）；desktop/mobile 图标与
  harmony 模式文案已登记。
- **Phase 3（已完成）**：`Environment.connectors` / `connectorProblems` 下发 manifest 元数据
  与图标；设置页自定义智能体行列出 manifest 与加载问题，「运行后端」可选 `auto` 或某个
  manifest（`dynamicBackends` 描述符标记 + `backendChoices/backendChoice` 动态选项，
  connector adapter 的 `chooseBackend`/`resolveBackend` 落实）；desktop（设置行、会话行、
  状态、悬停卡、回合头、阶段分隔、AgentPicker）与 mobile（labels、AgentMark）动态标签与
  图标；`community/adapters/index.json` 收录目录 + `AdapterIndex` schema；`templates/connector/`
  模板。仍留作后续：设置页里的接入市场/一键安装与界面删除接入（目前只列出已装与问题，不下载）。
- **Phase 4（已完成）**：manifest 字段全量接入描述符（capabilities / startModes /
  defaultStartMode / modes 文案与翻译 / setup / cli / environment / usageWhere / proxyPolicy），
  detect 用 cli + detect.commands 检查接入命令；`ConnectorInfo.manifest` 随环境下发，
  core/desktop/mobile 通过 `setConnectorManifests` 应用。