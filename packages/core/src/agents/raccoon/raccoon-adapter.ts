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
  name: '小浣熊',
  idPrefix: 'raccoon',
  permissionConfigId: 'permissionMode',
  modes: { ask: 'default', acceptEdits: 'acceptEdits', plan: 'plan', bypass: 'bypassPermissions' },
  preferResume: true,
  formQuestions: true,
  models: { method: 'antumi/list_models', parse: (result) => Models.safeParse(result).data?.models ?? null },
  startNote: ({ extraDirs }) => extraDirs.length ? `此会话还包含以下项目，请按绝对路径访问：\n${extraDirs.join('\n')}` : null
}

function home(): string {
  return os.homedir()
}

// box-agent-acp.exe 的已知位置，按优先级排列
function boxAgentCandidates(): string[] {
  const candidates = [
    path.join(home(), '.antumi', 'raccoon-runtime', 'bin', 'box-agent-acp.exe')
  ]
  if (process.platform === 'win32') {
    candidates.push(
      'D:/OtherSoftware/raccoonoffice-desktop/@raccoonoffice-desktop/resources/box-agent-runtime/bin/box-agent-acp.exe',
      path.join(process.env.LOCALAPPDATA ?? path.join(home(), 'AppData', 'Local'), 'Programs', 'raccoonoffice-desktop', 'resources', 'box-agent-runtime', 'bin', 'box-agent-acp.exe')
    )
  }
  return candidates
}

function findBoxAgentExe(): string | null {
  return boxAgentCandidates().find((candidate) => existsSync(candidate)) ?? null
}

function raccoonHome(): string {
  return path.join(home(), '.antumi', 'raccoon-home')
}

// box-agent 的 ACP 补全层：注入 configOptions、回答 antumi/list_models、
// 处理 set_config_option/set_mode，并把思考档位转成请求里的 reasoning_effort。
function wrapperScript(): string {
  return path.join(home(), '.antumi', 'bridges', 'box-agent-acp-wrap.mjs')
}

function signedIn(): boolean {
  return existsSync(path.join(raccoonHome(), 'config', 'auth.json'))
}

async function detectRaccoon(): Promise<AgentDetection> {
  const exe = findBoxAgentExe()
  if (!exe) return { status: 'missing', version: null, path: null, signedIn: null }
  // box-agent-acp 是 stdio ACP 服务，没有 --version；找到即算可用，版本未知。
  return { status: 'unknown', version: null, path: exe, signedIn: signedIn() }
}

export const raccoon: AgentAdapter = {
  kind: 'raccoon',
  detect: detectRaccoon,
  createDriver: (stageId, options) => new AcpDriver(dialect, stageId, {
    ...options, preferred: { ...options.preferred, permissionMode: options.preferred?.permissionMode ?? 'ask' }
  }),
  command: (launch) => {
    const exe = findBoxAgentExe()
    return {
      command: process.execPath,
      args: [wrapperScript()],
      env: {
        ELECTRON_RUN_AS_NODE: '1',
        BOX_AGENT_HOME: raccoonHome(),
        ...(exe ? { BOX_AGENT_EXE: exe } : {}),
        ...(launch.preferred ? { BOX_AGENT_LAUNCH: JSON.stringify({ preferred: launch.preferred }) } : {})
      }
    }
  },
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
