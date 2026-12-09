import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { ChatCatalog } from '@antumi/protocol'
import { launchFile } from '@antumi/protocol/node'
import { buildActiveAgentChildEnv, refreshActiveAgentProxy } from '../../agent-proxy'
import { findOnPath, parseVersion } from '../../environment-check'
import { probeChatCatalog } from '../../chat-catalog'
import { Rejection } from '../../rejection'
import { checkCliVersion } from '../cli-version-check'
import type { AgentDetection } from '../agent-adapter'
import { AcpDriver } from '../acp/acp-driver'
import { hermesDialect } from './hermes-dialect'

const execute = promisify(execFile)

// `hermes acp` as Antumi speaks it: 0.23 on, tested with 0.23.5.
export function hermesCompatible(version: string | null): boolean {
  if (!version) return false
  const [major = 0, minor = 0] = version.split('.').map(Number)
  return major > 0 || (major === 0 && minor >= 23)
}

async function hermesVersion(command: string): Promise<string | null> {
  await refreshActiveAgentProxy()
  const launch = launchFile(command, ['--version'], buildActiveAgentChildEnv('hermes'))
  const result = await execute(launch.file, launch.args, { env: launch.env, timeout: 15_000, maxBuffer: 1024 * 1024, windowsHide: true }).catch(() => null)
  return parseVersion(result?.stdout ?? '')
}

export async function detectHermes(pathEnv: string, platform: NodeJS.Platform): Promise<AgentDetection> {
  const path = await findOnPath('hermes', pathEnv, platform)
  if (!path) return { status: 'missing', version: null, path: null, signedIn: null }
  const version = await hermesVersion(path)
  return {
    status: hermesCompatible(version) ? 'ok' : 'unknown', version, path, signedIn: null,
    ...(!hermesCompatible(version) ? { problem: version === null ? 'probe-failed' as const : 'incompatible-version' as const } : {})
  }
}

export async function requireHermes(): Promise<string> {
  const command = await findOnPath('hermes', process.env.PATH ?? '', process.platform)
  if (!command) throw new Rejection('hermes-cli-missing', '未找到 Hermes Agent，请安装后重新检测')
  const version = await hermesVersion(command)
  checkCliVersion(command, version, hermesCompatible(version), new Rejection('hermes-upgrade-required', '请升级到 0.23 以上版本的 Hermes Agent（自带 hermes acp）'))
  return command
}

// Hermes lists a provider whose key is in the environment. Antumi runs it with the user's own
// configured providers, so a machine-wide xAI key stays out of its process.
export const HERMES_UNSET_ENV = ['XAI_API_KEY', 'GROK_MODELS_BASE_URL'] as const

// OpenRouter's paid models need credits the user does not have; its free SKUs and the free
// router stay, and so do the user's own endpoints.
export function hermesOffered(catalog: ChatCatalog | null): ChatCatalog | null {
  if (!catalog) return catalog
  return { models: catalog.models.filter((model) => !model.id.startsWith('openrouter:') || model.id.endsWith(':free') || model.id === 'openrouter:openrouter/free') }
}

// Session creation lists configured models and modes without sending anything to the model.
export async function hermesCatalog(cwd: string): Promise<ChatCatalog | null> {
  const catalog = await probeChatCatalog(new AcpDriver(hermesDialect, 'catalog', { cwd, extraDirs: [], resume: null }), { command: await requireHermes(), args: ['acp'], unsetEnv: HERMES_UNSET_ENV }, cwd, undefined, 'hermes')
  return hermesOffered(catalog)
}
