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
  - 新增三个图标组件：`DoubaoMark`、`RaccoonMark`、`DeepaiMark`（占位图标）
  - 在 `AGENT_MARKS` 对象中登记三个新图标

### 验证结果

- ✅ Protocol 层 typecheck 通过
- ✅ Core 层 typecheck 通过
- ✅ Desktop 层 typecheck 通过（exit code 0）
- ⏳ 全量 typecheck 在后台运行中

### 后续工作

1. **桥接脚本**：DeepAI 需要 `~/.antumi/bridges/deepai-acp-bridge.mjs`（约 700 行），目前尚未实现
2. **配置文件**：
   - 小浣熊需要 `~/.antumi/raccoon-home/config/config.yaml` 和 `auth.json`
   - 豆包需要 Magpie 网关配置
   - DeepAI 需要客户端凭据
3. **测试**：需要在实际环境中测试三个 agent 的对话功能
4. **图标优化**：当前使用占位图标，后续需要替换为官方 logo

### 影响范围

- **新增**：3 个 agent kind、3 个 descriptor、3 个 adapter、3 个图标
- **修改**：5 个文件（agent.ts、index.ts × 2、icons.tsx）
- **向后兼容**：完全兼容，不影响现有 agent

### 参考

- 原始实现参考：session sess_02ca16ce-dc9f-4abd-b494-632e70fa3f9f
- 桥接脚本位置：`~/.antumi/bridges/`
- 配置文件位置：`~/.antumi/`