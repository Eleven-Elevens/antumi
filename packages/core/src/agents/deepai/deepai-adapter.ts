import { existsSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { z } from 'zod'
import type { AgentAdapter, AgentDetection } from '../agent-adapter'
import type { AcpDialect } from '../acp/acp-dialect'
import { AcpConfig } from '../acp/acp-schema'
import { AcpDriver } from '../acp/acp-driver'

const Models = z.object({ models: z.array(z.object({ value: z.string(), name: z.string(), contextWindow: z.number().nullable().optional(), costRate: z.string().nullable().optional(), configOptions: z.array(AcpConfig) })) })

const dialect: AcpDialect = {
  name: 'DeepAI Code',
  idPrefix: 'deepai',
  permissionConfigId: 'permissionMode',
  modes: { ask: 'default', auto: 'auto', bypass: 'bypassPermissions' },
  preferResume: true,
  formQuestions: true,
  models: { method: 'antumi/list_models', parse: (result) => Models.safeParse(result).data?.models ?? null },
  startNote: ({ extraDirs }) => extraDirs.length ? `此会话还包含以下项目，请按绝对路径访问：\n${extraDirs.join('\n')}` : null
}

function deepaiHome(): string {
  return path.join(os.homedir(), '.deepai-code')
}

function bridgeScript(): string {
  return path.join(os.homedir(), '.antumi', 'bridges', 'deepai-acp-bridge.mjs')
}

function clientRuntime(): string {
  return path.join(deepaiHome(), 'userdata', 'server-runtime.json')
}

function signedIn(): boolean {
  return existsSync(path.join(deepaiHome(), 'userdata', 'secrets', 'deepai-account.bin'))
}

async function detectDeepai(): Promise<AgentDetection> {
  const bridge = bridgeScript()
  // 没有桥接脚本，或客户端从未启动过（没有 server-runtime.json），都算没装好。
  if (!existsSync(bridge)) return { status: 'missing', version: null, path: null, signedIn: null }
  const signed = signedIn()
  if (!existsSync(clientRuntime())) {
    // 桥在，但客户端还没跑过：可以装上，但还不可用。
    return { status: 'unknown', version: null, path: bridge, signedIn: signed, problem: 'probe-failed' }
  }
  // 桥和客户端都在。DeepAI 客户端没有 --version，版本未知。
  return { status: 'unknown', version: null, path: bridge, signedIn: signed }
}

export const deepai: AgentAdapter = {
  kind: 'deepai',
  detect: detectDeepai,
  createDriver: (stageId, options) => new AcpDriver(dialect, stageId, {
    ...options, preferred: { ...options.preferred, permissionMode: options.preferred?.permissionMode ?? 'ask' }
  }),
  command: () => ({
    command: process.execPath,
    args: [bridgeScript()],
    env: { ELECTRON_RUN_AS_NODE: '1', DEEPAI_CODE_HOME: deepaiHome() }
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
