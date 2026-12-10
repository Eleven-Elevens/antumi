import type { AgentAdapter } from '../agent-adapter'
import type { AcpDialect } from '../acp/acp-dialect'
import { parseAntumiModels } from '../acp/list-models'
import { AcpDriver } from '../acp/acp-driver'
import { bridgePath } from '../bridge-path'

const dialect: AcpDialect = {
  name: '豆包工作',
  idPrefix: 'doubao',
  permissionConfigId: '_permissions',
  modes: { ask: 'ask_always', auto: 'ask_risky', bypass: 'always_allow' },
  preferResume: true,
  formQuestions: true,
  // 豆包 CLI 起不了 Antumi 通过 session/new 交过去的 MCP 服务（MCP server startup failed），
  // 它自带 bash/read/write/sandbox 工具，因此不注入 Antumi MCP。
  ownMcpOnCommand: true,
  models: { method: 'antumi/list_models', parse: parseAntumiModels },
  startNote: ({ extraDirs }) => extraDirs.length ? `此会话还包含以下项目，请按绝对路径访问：\n${extraDirs.join('\n')}` : null
}

// 豆包 CLI 的 ACP 薄包装：补 antumi/list_models，数据来自 `doubao model list`。
function wrapperScript(): string {
  return bridgePath('doubao-acp-wrap.mjs')
}

export const doubao: AgentAdapter = {
  kind: 'doubao',
  createDriver: (stageId, options) => new AcpDriver(dialect, stageId, {
    ...options, preferred: { ...options.preferred, permissionMode: options.preferred?.permissionMode ?? 'ask' }
  }),
  command: () => ({
    command: process.execPath,
    args: [wrapperScript()],
    env: { ELECTRON_RUN_AS_NODE: '1' }
  }),
  permissionModes: Object.keys(dialect.modes),
  fallbackMode: 'ask',
  session: { preassignedId: false, folderBound: true, nativeFork: 'none' },
  mcpApproval: 'antumi',
  optionsFromState: true,
  installation: (platform) => ({ agent: 'doubao', shell: platform === 'win32' ? 'powershell' : 'bash', command: 'npm install -g @bytedance/doubao-cli' }),
  installWithoutApplication: true,
  discovery: { commands: ['doubao'], applications: {} }
}