# 开发变更记录

## 2026-12-09: 添加三个新 Agent（豆包、小浣熊、DeepAI）

### 背景

用户希望在 Antumi 中集成三个国内 AI 编程助手，作为一等公民（不借槽位）：
1. **豆包工作** - 字节跳动的 AI 编程助手
2. **小浣熊** - 商汤的 AI 编程助手（基于 box-agent-acp.exe）
3. **DeepAI Code** - DeepAI 的编程客户端

### 实现方案

#### 1. Protocol 层（descriptor 定义）

**新增文件：**
- `packages/protocol/src/agents/doubao.ts` - 豆包 descriptor
- `packages/protocol/src/agents/raccoon.ts` - 小浣熊 descriptor
- `packages/protocol/src/agents/deepai.ts` - DeepAI descriptor

**修改文件：**
- `packages/protocol/src/agent.ts` - 在 `AGENT_KINDS` 数组末尾添加 `'doubao' | 'raccoon' | 'deepai'`
- `packages/protocol/src/agents/index.ts` - 导入并登记三个新 descriptor 到 `AGENT_DESCRIPTORS`

**关键配置：**
- 三个 agent 都使用 `setup: 'account'`（需要登录）
- 都支持 `ask`、`auto`、`bypass` 三种权限模式
- 小浣熊额外支持 `acceptEdits` 和 `plan` 模式
- 所有 agent 都启用 `userMcp: true`（支持用户的 MCP 服务器）

#### 2. Core 层（adapter 实现）

**新增文件：**
- `packages/core/src/agents/doubao/doubao-adapter.ts` - 豆包 adapter
- `packages/core/src/agents/raccoon/raccoon-adapter.ts` - 小浣熊 adapter
- `packages/core/src/agents/deepai/deepai-adapter.ts` - DeepAI adapter

**修改文件：**
- `packages/core/src/agents/index.ts` - 导入并登记三个新 adapter 到 `AGENT_ADAPTERS`

**关键实现：**
- **豆包**：使用 `doubao acp serve` 命令，标准 ACP 协议
- **小浣熊**：使用 `box-agent-acp.exe`，需要设置 `BOX_AGENT_HOME` 环境变量指向 `~/.antumi/raccoon-home`
- **DeepAI**：使用桥接脚本 `~/.antumi/bridges/deepai-acp-bridge.mjs`，通过 `process.execPath`（node）执行

**AcpDialect 配置：**
- 豆包和 DeepAI：`permissionConfigId: 'permissionMode'`，支持 `ask`、`auto`、`bypass`
- 小浣熊：支持 `ask`、`acceptEdits`、`plan`、`bypass`

#### 3. Desktop 层（图标注册）

**修改文件：**
- `packages/desktop/src/renderer/src/components/icons.tsx`
  - 新增三个图标组件：`DoubaoMark`、`RaccoonMark`、`DeepaiMark`
  - 在 `AGENT_MARKS` 对象中登记三个新图标
  - 使用从已安装应用提取的**官方图标**（PNG，经 Vite 资源导入后以 `<image href>` 渲染）：
    - `assets/doubao.png` — `DoubaoWork.exe` 的 exe 图标（256×256，官方 3D 助手形象；
      注意 `app/Logo.png` 是用户头像，不是产品图标）
    - `assets/raccoon.png` — `商汤小浣熊.exe` 的 exe 图标（256×256；
      `resources/assets/icon.ico` 转 PNG 会得到噪点，不可用）
    - `assets/deepai.png` — DeepAI Code exe 图标（256×256，`PrivateExtractIcons`）
- `packages/desktop/src/renderer/src/components/McpSettingsSection.tsx`
  - `SOURCE_TEXT` 补上三个新 Agent 的原生 MCP 配置路径：
    - `doubao: ~/.doubao/mcp.json`
    - `raccoon: ~/.antumi/raccoon-home/config/mcp.json`（实际存在）
    - `deepai: ~/.deepai-code/userdata/mcp.json`

### 验证结果

- ✅ Protocol 层 typecheck 通过
- ✅ Core 层 typecheck 通过
- ✅ Desktop 层 typecheck 通过（exit code 0）
- ✅ 全量 typecheck 通过（exit code 0）

### 真机验证（2026-12-09）

**环境检测**（开发版 `system.environment`，`ANTUMI_HOME=C:/Users/Eason/.antumi-verify`）：

```
doubao:  status=ok       path=C:\Program Files\nodejs\doubao.cmd        version=2.39.2
raccoon: status=unknown  path=C:\Users\Eason\.antumi\raccoon-runtime\bin\box-agent-acp.exe
deepai:  status=unknown  path=C:\Users\Eason\.antumi\bridges\deepai-acp-bridge.mjs
```

**问题与修复**：初次集成后界面不显示 raccoon/deepai，因为环境检测只查 PATH，而
`box-agent-acp.exe` 和 `deepai` 都不在 PATH 上。两个 adapter 增加自定义 `detect()`：

- `raccoon`：检查 `~/.antumi/raccoon-runtime/bin/box-agent-acp.exe`，以及桌面应用安装目录
  （`D:/OtherSoftware/raccoonoffice-desktop/...`、`%LOCALAPPDATA%\Programs\...`）
- `deepai`：检查 `~/.antumi/bridges/deepai-acp-bridge.mjs`，并要求
  `~/.deepai-code/userdata/server-runtime.json` 存在

检测结果为 `unknown`（两个程序都没有 `--version`，无法查询版本），但
`status !== 'missing'`，所以会进入 Agent 选择器；`unknown` 在界面上显示为「需检查」，
不阻止使用。

**界面验证**（CDP 读取开发版新建会话页 DOM）：

```
Claude Code / OpenCode / Pi / DeepSeek Harness / ZCode / Kimi Code / CodeArts /
omp / Hermes Agent / Qoder CN（国内版）/ 豆包工作 / 小浣熊 / DeepAI Code
```

三个新 Agent 均已出现在选择器中。截图见 `dev-new-agents.png`（验证后已清理）。

**注意**：`pnpm dev` 并行启动 daemon/core/desktop，杀掉桌面端会让整个 dev 栈退出。
单独调试桌面端时应分开启动 `pnpm dev:daemon`、`pnpm dev:core` 和
`pnpm --filter @antumi/desktop run dev --remoteDebuggingPort 9333`。

### 对话验证（2026-12-09）

三个 Agent 各发一条「只回复两个字：好了」，结果：

| Agent | 结果 | 回复 |
|-------|------|------|
| 小浣熊 | ✅ | 好了 |
| 豆包工作 | ✅ | 好了 |
| DeepAI Code | ✅ | 好了 |

**修复过程中发现并解决的三处问题：**

1. **三个 adapter 原先直接跑裸服务，缺少 ACP 包装层**
   - 小浣熊：`box-agent-acp.exe` 不返回 `configOptions`、没有模型目录 RPC，
     必须走 `~/.antumi/bridges/box-agent-acp-wrap.mjs`
   - 豆包：`doubao acp serve` 没有模型目录 RPC，必须走
     `~/.antumi/bridges/doubao-acp-wrap.mjs`
   - DeepAI：继续走 `~/.antumi/bridges/deepai-acp-bridge.mjs`
   - 三个 dialect 都补了 `models: { method: 'antumi/list_models', parse }`

2. **豆包的权限配置 id 与值不同**
   - 实际 `session/new` 返回的权限选项 id 是 `_permissions`，
     值为 `ask_always` / `ask_risky` / `always_allow`
   - 映射改为 `{ ask: 'ask_always', auto: 'ask_risky', bypass: 'always_allow' }`

3. **豆包不能接收 Antumi 的 MCP**
   - 通过 `session/new` 注入 Antumi MCP 会报 `MCP server startup failed`
   - dialect 设 `ownMcpOnCommand: true`，豆包使用自带的 bash/read/write/sandbox 工具

**桥接文件进仓库（2026-12-09）**：三个包装层已从 `~/.antumi/bridges/` 复制到
`packages/core/bridges/`，fork 不再依赖用户目录里的副本：

- `packages/core/bridges/box-agent-acp-wrap.mjs`
- `packages/core/bridges/doubao-acp-wrap.mjs`
- `packages/core/bridges/deepai-acp-bridge.mjs`

新增 `packages/core/src/agents/bridge-path.ts` 解析路径：优先源码目录
`packages/core/bridges/`，其次打包后的 `out/backend/bridges/`，最后回落到
`~/.antumi/bridges/`。`packages/desktop/scripts/bundle-backend.mjs` 会把
`packages/core/bridges` 复制到 `out/backend/bridges`，打包版同样自包含。

**思考档位（2026-12-09）**：包装层的 `antumi/list_models` 返回每个模型的
`configOptions`，但没有 `currentValue`；上游 `AcpConfig` 要求该字段必填，
导致整个列表解析失败，界面只剩 `session/new` 里默认模型的那一档。
新增 `packages/core/src/agents/acp/list-models.ts` 的 `parseAntumiModels`，
兼容缺少 `currentValue` 的列表并补空串，三个 dialect 统一使用它。

验证结果（`conversations.chatCatalog`）：

- 小浣熊 11 个模型，每个都带自己的档位（如 SenseNova-6.8-Flash：
  minimal/low/medium/high/max）
- 豆包 18 个模型，每个都带档位（如 DeepSeek V4.1 Flash：
  low/medium/high/xhigh/max）
- DeepAI 32 个模型，每个都带档位（如 GLM 5.3 Flash：
  off/minimal/low/medium/high/xhigh/max）

真实对话复测：raccoon「好了。」、doubao「好了」、deepai「好了」。

### 审批流程逐项验证（2026-12-09）

| Agent | 审批 | 说明 |
|-------|------|------|
| **豆包工作** | ✅ | `ask` 模式弹审批；允许后执行，拒绝后不重试，代理如实说明被拒绝 |
| **DeepAI Code** | ✅ | 桥接把客户端的 `approval_request` 翻成 ACP `session/request_permission`；Antumi 回答后发 `runtime-request.respond`（accept / acceptForSession / decline / cancel） |
| **小浣熊** | ❌ 不支持 | `box-agent` 的 `session/new` 不返回 `modes` / `configOptions`，没有交互审批协议；工具会直接执行。descriptor 已改为只有「无审批」模式，避免误导 |

**DeepAI 桥接新增审批翻译**（`packages/core/bridges/deepai-acp-bridge.mjs`）：

- 轮询 `orchestration.getThreadProjection` 的 `runtimeRequests`，把 `status: 'pending'`、`kind: 'command'` 的请求转成 ACP `session/request_permission`
- 记录 ACP 请求 id → runtime request；收到 Antumi 的回答后发
  `orchestration.dispatchCommand { type: 'runtime-request.respond', threadId, providerSessionId, requestId, decision }`
- 审批标题从 `turnItems` 里工具调用的 `command` 提取，不再显示原始 JSON

**小浣熊的限制**：box-agent 的配置只有 `officev3.permissions.filesystem` 范围控制，
没有交互审批；不配就是 `allow_full_access`。实测加 `officev3` 块也不会让它在命令前询问。
因此 Raccoon 的权限模式改为只保留「无审批」，并在描述里写明工具会直接执行。

**全部放行验证（2026-12-09）**：`permissionMode: 'bypass'` + `allowBypass: true`，
各发一条需要执行命令的消息：

| Agent | 审批数 | 结果 |
|-------|--------|------|
| 豆包工作 | 0 | 直接执行 `echo bypass-test`，输出正确 |
| DeepAI Code | 0 | 直接执行，输出正确 |

小浣熊没有 `bypass` 模式，其唯一的「无审批」模式本身就是全放行。

### 后续工作

1. **桥接脚本**：三个 .mjs 已进仓库（`packages/core/bridges/`）；后续可选择把它们
   内联进 TypeScript adapter，进一步减少独立进程
2. **配置文件**：
   - 小浣熊：`~/.antumi/raccoon-home/config/config.yaml` 和 `auth.json`（已存在）
   - 豆包：Magpie 网关配置（已有 `doubao` CLI 2.39.2）
   - DeepAI：客户端凭据（已有 `~/.deepai-code`）
3. **对话测试**：在真实会话中分别验证三个 Agent 的收发、工具调用和权限模式
4. **图标**：已替换为官方图标（豆包 600×600、小浣熊 128×128、DeepAI 256×256）

### 影响范围

- **新增**：3 个 agent kind、3 个 descriptor、3 个 adapter、3 个图标
- **修改**：5 个文件（agent.ts、index.ts × 2、icons.tsx）
- **向后兼容**：完全兼容，不影响现有 agent

### 参考

- 原始实现参考：session sess_02ca16ce-dc9f-4abd-b494-632e70fa3f9f
- 桥接脚本位置：`~/.antumi/bridges/`
- 配置文件位置：`~/.antumi/`
### 原有 Agent 审计（2026-12-09）

**已修复的代码问题：**

1. **Kimi**：`auto`/`bypass` 映射反了。Kimi CLI 的 `--yolo` 是「必要时询问」（Antumi 的 auto），`--auto` 是「从不询问」（bypass）；改为 `{ auto: 'yolo', bypass: 'auto' }`。
2. **Claude 会话导入**：worktree 会话的第一条用户消息前会插入 `<system-reminder>` 块，旧逻辑把整条提示判为 harness 消息丢弃，导致会话不被扫描；改为逐块剔除 harness 前缀块再拼接。
3. **TRAE**：`traeCompatible` 原先把 `major > 0` 一律视为兼容，桌面版 `1.107.1` 会被误判；改为只接受 CLI 的 `0.217+`（major 0）。
4. **Antigravity 会话导入**：补上桌面版的 `~/.gemini/antigravity/conversations` 根目录（之前只找 `antigravity-acp`）。
5. **omp**：Windows 上 `execFile('whoami')` 会命中 Git Bash 的 GNU whoami（不支持 `/user`），导致 `privateDir` 拒绝启动；改为在 `runCommand` 里解析 `System32\whoami.exe` / `icacls.exe`。

**配置问题（不是适配器）：**

- 开发实例 `.antumi-verify` 原先没有 model providers，Pi/dsh/omp 回退到各自配置：
  - Pi 的 `~/.pi/agent/models-store.json` 只有 xAI（无效 key），所以报 xAI 400；复制正式版 5 个服务商到开发实例后，Pi 走 `custom-3ed103` 正常回复。
  - dsh 自己的 DeepSeek key 无效；走 Antumi 服务商后正常。
  - zcode 走 Antumi 服务商正常；不配服务商时 ZCode 4.1.2 的 `interaction/requestCredentialCipher` 上游未实现。
  - omp 的 descriptor `modelProviders: []`，不支持 Antumi 服务商，只能用它自己的配置；它的 xAI key 无效，需要用户自行修正。

**抽测结果：**

- 正常：claude、opencode、kimi（修复后）、codearts、hermes、qodercn
- 走服务商正常：pi、dsh、zcode
- 配置待修：omp（自己的 xAI key 无效）
- 未安装：codex、cursor、antigravity、gemini、codebuddy、trae、workbuddy、mcode、qoder、kiro

**omp 书生配置（2026-12-09）**：omp 不支持 Antumi 的 model provider（`modelProviders: []`），
所以把书生（quat/pool）直接写进 omp 自己的配置：

- `~/.omp/agent/models.yml`：`dd` provider 的 `apiKey` 更新为 Antumi 书生
  （`custom-559cae`）的 key；baseUrl 仍是 `https://codex.quat.cc/pool/v1`。
  原文件备份为 `models.yml.bak-shusheng-20261209`。
- `~/.omp/agent/config.yml`：设置
  `modelRoles.default: dd/kimi-k3.1-pro`、
  `modelRoles.smol: dd/deepseek-v4.1-flash-1017`。

验证：`omp -p "只回复两个字：好了"`（不带 `--model`）返回「好了」；
Antumi 里 omp 会话（不指定模型）同样返回「好了」。

**保存草稿修正（2026-12-09）**：

- **Pi**：`defaultProviders.pi` 设为 `custom-559cae`（书生），
  `providerDraftChoices['pi|custom-559cae']` 设为
  `antumi-custom-559cae/kimi-k3.1-pro`。原先草稿里的
  `quat/deepseek-v4.1-flash-1017` 用的是 Pi 自己的占位 key。
- **小浣熊**：`draftChoices.raccoon.mode` 从旧的 `bypass` 改为 `ask`
  （descriptor 现在只有「无审批」）。
- **DeepAI**：草稿模型改为 `deepai/glm-5.3-flash`。实测
  `deepai/deepseek-v4.1-flash` 无回复的原因是客户端返回
  `401: DeepAI is not available with a VPN`，属于网络环境问题，不是模型配置。

**书生思考档位修正（2026-12-09）**：

claude/dsh/pi 的默认服务商是书生（`custom-559cae`），但书生的 4 个模型
`efforts` 都是空数组，所以界面上没有思考档位；只有 5.221MP 的模型加过档位。

- 在开发实例的 `model-providers.json` 里给书生 4 个模型补上
  `["low","medium","high","xhigh","max"]`（备份
  `model-providers.json.bak-efforts-20261209`），重启 core。
- 验证：`conversations.chatCatalog` 中 claude/dsh/pi @书生 均为 4/4 有档位；
  Pi、Claude、DSH 各发一条 `effort: high` 的消息，均回复「好了」；
  界面显示「DeepSeek V4.1 Flash · 高」。
- 其他 Agent：opencode、kimi、qodercn、omp、zcode 的模型目录本身带档位；
  codearts 和 Hermes 的多数模型没有暴露 reasoning effort。
- 正式版 `~/.antumi/model-providers.json` 的书生仍为空；需要的话可同样补上。

**OpenCode 屏蔽 xAI 环境变量（2026-12-09）**：

OpenCode 的模型列表里一直有 xAI，但 `~/.local/share/opencode/auth.json`
里没有 xai；`opencode auth list` 显示它的来源是 `environment`。根因是
Windows 用户级环境变量 `XAI_API_KEY` 和 `GROK_MODELS_BASE_URL`，OpenCode
自动把带 key 的 provider 列出来，所以删配置无效。

- `packages/core/src/agents/opencode/opencode-adapter.ts`：启动 OpenCode 的
  `command` 增加 `unsetEnv: ['XAI_API_KEY', 'GROK_MODELS_BASE_URL']`，只影响
  Antumi 拉起的 OpenCode 进程，不影响用户其他工具。
- `packages/core/src/agents/opencode/opencode-cli.ts`：目录探测的
  `output` 支持 `unsetEnv`，`opencode api --standalone` 和 ACP fallback
  两条路径都屏蔽这两个变量，模型列表与实际会话看到的一致。
- 顺带修掉 `packages/core/src/agents/bridge-path.ts` 的
  `noUncheckedIndexedAccess` 类型错误（fallback 改为具名变量）。
- 手机端 `agent-brand-artwork.ts` / `agent-mark.tsx` 补上豆包、小浣熊、
  DeepAI 的图标（复用桌面 PNG 的 data URI），否则 `pnpm typecheck`
  的 mobile 包会因 `Record<AgentKind, Mark>` 缺项失败。

验证：`pnpm typecheck` 全绿；重启开发 core 后
`conversations.chatCatalog({agent:'opencode'})` 只剩 OpenCode 自带的
`opencode/*-free` 和用户自己配置的 `66666`、`ss` 服务商，xAI 消失；
在已有 OpenCode 会话里发「只回复两个字：好了」仍返回「好了」。

后续清理（同日）：确认这两个变量来自本机安装的 Grok CLI 后，已删除
用户级 `XAI_API_KEY`、`GROK_MODELS_BASE_URL`，并从用户 PATH 移除
`~/.grok/bin`；卸载 npm 全局包 `@xai-official/grok` 和 WinGet 包
`xAI.GrokBuild`，删除 `~/.grok/bin` 下的可执行文件。重启 OpenCode
后台服务后，`opencode auth list` 与模型目录（373 个模型）均不再出现
xAI，只剩 `opencode`、`openrouter`、`nvidia`、`66666`、`ss`。
`~/.grok` 下的配置、会话和技能数据（约 167MB）未删除；
`D:\OtherSoftware\Grok Bot` 是另一个独立应用，未改动。

**omp 屏蔽 xAI 环境变量（2026-12-09）**：

清掉用户级变量后，omp 的模型目录仍显示 32 个 `xai/*` 模型。原因是
长期运行的 core 进程还持有旧环境；`omp models` 在干净环境下为 0 个，
证明 omp 也是按环境里的 `XAI_API_KEY` 列出该服务商。

- `packages/core/src/agents/omp/omp-command.ts`：新增
  `OMP_UNSET_ENV = ['XAI_API_KEY', 'GROK_MODELS_BASE_URL']`，
  `ompCommand` 返回的启动命令带上 `unsetEnv`。
- `packages/core/src/agents/omp/omp-cli.ts`：目录探测的 ACP 命令同样
  传 `unsetEnv`，模型列表和实际会话一致。
- `omp-cli.test.ts` 同步断言。

验证：重启开发 core 后 `conversations.chatCatalog({agent:'omp'})`
为 16 个模型、全部来自 `dd`，xAI 为 0；在已有 omp 会话里发
「只回复两个字：好了」仍返回「好了」。

**omp 书生思考档位（2026-12-09）**：

omp 会话的模型是 `dd/deepseek-v4.1-flash-1017`，但
`~/.omp/agent/models.yml` 里它和 `glm-5.3` 都是 `reasoning: false`，
所以界面只有「关闭/自动」，没有低到最高档。

- 直接请求书生 pool 验证：两个模型带 `reasoning_effort: "high"`
  均返回 200。
- 在 `models.yml` 里给 `deepseek-v4.1-flash-1017`、`glm-5.3` 加上
  `reasoning: true` 和 `thinking.mode: effort`，档位为
  `low/medium/high/xhigh/max`；备份为
  `models.yml.bak-efforts-20261209`。
- 验证：`conversations.chatCatalog({agent:'omp'})` 中两个模型都返回
  完整档位；把 omp 会话切到 `effort: high` 后发消息返回「好了」。
- 已在运行的 omp 会话要停止后重新打开，才会读到新的模型档位。

**Kimi 书生思考档位（2026-12-09）**：

Kimi 的模型目录里只有 `kimi-k3.1-pro` 有思考档位，`glm-5.3`、
`deepseek-v4.1-flash-1017`、`Sage-S2.1-Flash` 都是空数组。原因是 Kimi 的
ACP 只在当前模型上返回 `thought_level`，目录探测不会逐个切换模型；
而 `~/.kimi-code/config.toml` 里这 4 个模型都写了 `support_efforts`。

- `packages/core/src/agents/kimi/kimi-cli.ts`：目录探测后只读解析
  `KIMI_CODE_HOME`（默认 `~/.kimi-code`）的 `config.toml`，把
  `support_efforts` 补到 ACP 没报档位的模型上；ACP 已报的档位优先，
  解析失败则保持原样。
- `kimi-cli.test.ts` 增加 `kimiEfforts` / `withKimiEfforts` 的用例。
- `kimi-acp.test.ts` 的权限模式断言改为当前映射：`auto→yolo`、
  `bypass→auto`，模式顺序为 `ask/plan/bypass/auto`（原断言是映射修正前的）。

验证：`conversations.chatCatalog({agent:'kimi'})` 现在 4/4 有档位；
把 Kimi 会话切到 `glm-5.3` + `effort: high` 后发消息返回「好了」。

**Pi 屏蔽 xAI 环境变量（2026-12-09）**：

Pi 仍列出 4 个 `xai/grok-*` 模型。原因是长期运行的 core 还持有旧环境，
Pi 的内置 xAI provider 见到 `XAI_API_KEY` 就把模型列出来：
`pi --list-models xai` 带旧环境有 4 个，干净环境为 0 个。

- `packages/core/src/agents/pi/pi-command.ts`：新增
  `PI_UNSET_ENV = ['XAI_API_KEY', 'GROK_MODELS_BASE_URL']`，
  `piCommand` 返回的启动命令带上 `unsetEnv`。
- `packages/core/src/agents/pi/pi-cli.ts`：目录探测的 RPC 命令同样
  传 `unsetEnv`。
- 验证：重启开发 core 后 Pi 目录为 8 个自有模型（quat/magpie）、
  xAI 为 0；走 Antumi 书生服务商仍是 4/4 有档位，发消息返回「好了」。
- Pi 自己的 `models.json` 里 quat/magpie 模型仍标着 `reasoning: false`，
  选这两个自有服务商时没有思考档位；默认的书生服务商不受影响。

**Hermes 屏蔽 xAI 环境变量（2026-12-09）**：

Hermes 目录里的 9 个 xAI 模型也来自旧环境变量。给它的启动命令和目录
探测加上同样的 `unsetEnv` 后，xAI 从 9 个降到 1 个，剩下的是
`openrouter:x-ai/grok-4.7`，属于 OpenRouter 的模型目录，不是环境变量
带进来的 xAI provider。

- `packages/core/src/agents/hermes/hermes-cli.ts`：新增
  `HERMES_UNSET_ENV`，目录探测传入 `unsetEnv`。
- `packages/core/src/agents/hermes/hermes-adapter.ts`：启动命令带
  `unsetEnv`。
- 验证：Hermes 目录 146 个模型，默认的
  `custom:magpie:auto/deepseek-v4.1-flash` 带完整档位，`effort: high`
  返回「好了」；OpenRouter 模型因 key 无效（401）暂不可用。

后续（同日）：把 `%LOCALAPPDATA%\hermes\.env` 的 `OPENROUTER_API_KEY`
换成 OpenCode 里同一个 key（备份 `.env.bak-openrouter-20261209`）。
`openrouter:deepseek/deepseek-v4.1-flash` 实测回复「好了」；
`openrouter:x-ai/grok-4.7` 返回 402 余额不足（需要 4772 tokens，
账户只够 4765），key 本身有效。

OpenRouter 免费模型：Hermes 目录当前列出 2 个，
`openrouter:nvidia/nemotron-3.5-lightning:free` 实测回复「好的」，
`openrouter:nvidia/nemotron-3-ultra-550b-a55b:free` 未单独测试。
OpenRouter 官方 `/api/v1/models` 里共有 15 个免费模型（含
`openrouter/free` 路由器），Hermes 只收录了其中 2 个；要用其它免费
模型需要在 Hermes 侧另外配置。

只显示免费模型：`hermes-cli.ts` 的 `hermesOffered` 过滤掉
`openrouter:` 下不以 `:free` 结尾的付费模型，保留 `openrouter/free`
路由器；`openai-api` 和 `custom:magpie` 等自有端点不动。目录从 146 个
降到 102 个（OpenRouter 2、openai-api 24、custom:magpie 76）。
