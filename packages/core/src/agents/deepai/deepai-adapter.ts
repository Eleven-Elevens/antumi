import path from 'node:path'
import os from 'node:os'
import type { AgentAdapter } from '../agent-adapter'
import type { AcpDialect } from '../acp/acp-dialect'
import { AcpDriver } from '../acp/acp-driver'

const dialect: AcpDialect = {
  name: 'DeepAI Code',
  idPrefix: 'deepai',
  permissionConfigId: 'permissionMode',
  modes: { ask: 'default', auto: 'auto', bypass: 'bypassPermissions' },
  preferResume: true,
  formQuestions: true,
  startNote: ({ extraDirs }) => extraDirs.length ? `此会话还包含以下项目，请按绝对路径访问：\n${extraDirs.join('\n')}` : null
}

// DeepAI 的桥接脚本路径
function findBridgeScript(): string {
  return path.join(os.homedir(), '.antumi', 'bridges', 'deepai-acp-bridge.mjs')
}

export const deepai: AgentAdapter = {
  kind: 'deepai',
  createDriver: (stageId, options) => new AcpDriver(dialect, stageId, {
    ...options, preferred: { ...options.preferred, permissionMode: options.preferred?.permissionMode ?? 'ask' }
  }),
  command: () => ({
    command: process.execPath, // node
    args: [findBridgeScript()]
  }),
  permissionModes: Object.keys(dialect.modes),
  fallbackMode: 'ask',
  session: { preassignedId: false, folderBound: true, nativeFork: 'none' },
  mcpApproval: 'antumi',
  optionsFromState: true,
  installation: (platform) => ({
    agent: 'deepai',
    shell: platform === 'win32' ? 'powershell' : 'bash',
    command: '从 deepai.org 下载 DeepAI Code 客户端'
  }),
  installWithoutApplication: false,
  discovery: { 
    commands: ['deepai'], 
    applications: { 
      win32: ['DeepAI Code'],
      darwin: ['DeepAI Code.app']
    } 
  }
}