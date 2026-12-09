import type { AgentAdapter } from '../agent-adapter'
import type { AcpDialect } from '../acp/acp-dialect'
import { AcpDriver } from '../acp/acp-driver'

const dialect: AcpDialect = {
  name: '豆包工作',
  idPrefix: 'doubao',
  permissionConfigId: 'permissionMode',
  modes: { ask: 'default', auto: 'auto', bypass: 'bypassPermissions' },
  preferResume: true,
  formQuestions: true,
  startNote: ({ extraDirs }) => extraDirs.length ? `此会话还包含以下项目，请按绝对路径访问：\n${extraDirs.join('\n')}` : null
}

export const doubao: AgentAdapter = {
  kind: 'doubao',
  createDriver: (stageId, options) => new AcpDriver(dialect, stageId, {
    ...options, preferred: { ...options.preferred, permissionMode: options.preferred?.permissionMode ?? 'ask' }
  }),
  command: () => ({ command: 'doubao', args: ['acp', 'serve'] }),
  permissionModes: Object.keys(dialect.modes),
  fallbackMode: 'ask',
  session: { preassignedId: false, folderBound: true, nativeFork: 'none' },
  mcpApproval: 'antumi',
  optionsFromState: true,
  installation: (platform) => ({ agent: 'doubao', shell: platform === 'win32' ? 'powershell' : 'bash', command: 'npm install -g @bytedance/doubao-cli' }),
  installWithoutApplication: true,
  discovery: { commands: ['doubao'], applications: {} }
}