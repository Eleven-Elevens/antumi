import path from 'node:path'
import os from 'node:os'
import type { AgentAdapter } from '../agent-adapter'
import type { AcpDialect } from '../acp/acp-dialect'
import { AcpDriver } from '../acp/acp-driver'

const dialect: AcpDialect = {
  name: '小浣熊',
  idPrefix: 'raccoon',
  permissionConfigId: 'permissionMode',
  modes: { ask: 'default', acceptEdits: 'acceptEdits', plan: 'plan', bypass: 'bypassPermissions' },
  preferResume: true,
  formQuestions: true,
  startNote: ({ extraDirs }) => extraDirs.length ? `此会话还包含以下项目，请按绝对路径访问：\n${extraDirs.join('\n')}` : null
}

// box-agent-acp.exe 的安装路径探测
function findBoxAgentExe(): string {
  // 优先用复制到 Antumi 目录的副本
  const antumiCopy = path.join(os.homedir(), '.antumi', 'raccoon-runtime', 'bin', 'box-agent-acp.exe')
  // TODO: 实际检查文件是否存在，回落到桌面应用安装目录
  return antumiCopy
}

export const raccoon: AgentAdapter = {
  kind: 'raccoon',
  createDriver: (stageId, options) => new AcpDriver(dialect, stageId, {
    ...options, preferred: { ...options.preferred, permissionMode: options.preferred?.permissionMode ?? 'ask' }
  }),
  command: () => ({
    command: findBoxAgentExe(),
    args: [],
    env: {
      BOX_AGENT_HOME: path.join(os.homedir(), '.antumi', 'raccoon-home')
    }
  }),
  permissionModes: Object.keys(dialect.modes),
  fallbackMode: 'ask',
  session: { preassignedId: false, folderBound: true, nativeFork: 'none' },
  mcpApproval: 'antumi',
  optionsFromState: true,
  installation: (platform) => ({
    agent: 'raccoon',
    shell: platform === 'win32' ? 'powershell' : 'bash',
    command: '从商汤小浣熊桌面应用安装，或运行官方安装脚本'
  }),
  installWithoutApplication: false,
  discovery: { 
    commands: ['box-agent'], 
    applications: { 
      win32: ['raccoonoffice-desktop'],
      darwin: ['Raccoon Office.app']
    } 
  }
}