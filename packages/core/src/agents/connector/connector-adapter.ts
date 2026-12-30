import { access, constants } from 'node:fs/promises'
import path from 'node:path'
import type { AgentAdapter } from '../agent-adapter'
import type { AcpDialect } from '../acp/acp-dialect'
import { AcpDriver } from '../acp/acp-driver'
import { probeChatCatalog } from '../../chat-catalog'
import { findOnPath } from '../../find-on-path'
import { Rejection } from '../../rejection'
import type { AgentCommand } from '../../agent-command'
import type { ChatStageOptions } from '../../chat-driver'
import { AUTO_BACKEND, type LoadedAdapterManifest } from '@antumi/protocol'
import { adaptersDir, loadConnectorManifests, manifestFor, resolveConnectorArgv } from './manifest-loader'

// The connector agent runs whatever an outside manifest describes (docs/ADAPTERS.md): one generic
// dialect whose name and mode spellings come from the manifest, and a command resolved from it.
// Manifests are a handful of small JSON files, so they are read when asked rather than watched.
const connectorDialect = (loaded: LoadedAdapterManifest | null): AcpDialect => ({
  name: loaded?.manifest.label ?? '自定义智能体',
  // One prefix for the kind: request ids are matched per session, and a connector's id can change
  // under its folder, which a prefix may not.
  idPrefix: 'connector',
  // Only the modes the manifest maps to its session's own mode ids (modeValues) are switched; a
  // mode left without a mapping is the agent's own default and no switch is asked for it.
  modes: loaded?.manifest.modeValues ?? {},
  signIn: { hint: loaded?.manifest.environment.signIn ?? '按接入自己的说明登录' }
})

// A preferred permission mode the manifest maps no session mode id to is dropped: the agent's own
// default stands. Asked to switch to an id it does not list (or to an agent that lists no modes at
// all), the driver would fail the start instead.
function driverOptions(loaded: LoadedAdapterManifest | null, options: ChatStageOptions): ChatStageOptions {
  const preferred = options.preferred
  const mode = preferred?.permissionMode
  if (!preferred || mode === undefined || Object.hasOwn(connectorDialect(loaded).modes, mode)) return options
  return { ...options, preferred: { ...preferred, permissionMode: undefined } }
}

function requireManifest(backend: string | null | undefined): LoadedAdapterManifest {
  const loaded = manifestFor(loadConnectorManifests().manifests, backend)
  if (loaded) return loaded
  throw new Rejection('connector-not-installed', backend
    ? `找不到 id 为「${backend}」的接入：把它的文件夹放进 ${adaptersDir()} 后点「重新检测」`
    : `还没有接入：把接入文件夹（manifest.json）放进 ${adaptersDir()} 后点「重新检测」`)
}

// The command that means a manifest's agent is installed: its own `cli`, else any of its
// `detect.commands`. A path-shaped name is checked inside the manifest's folder (as argv entries
// are resolved); a bare one on the path.
async function findConnectorCommand(loaded: LoadedAdapterManifest, pathEnv: string, platform: NodeJS.Platform): Promise<string | null> {
  for (const name of [loaded.manifest.cli, ...(loaded.manifest.detect?.commands ?? [])]) {
    if (name.includes('/') || name.includes('\\') || name.startsWith('.') || /^[A-Za-z]:/.test(name)) {
      const resolved = path.resolve(loaded.dir, name)
      if (await access(resolved, platform === 'win32' ? constants.F_OK : constants.X_OK).then(() => true, () => false)) return resolved
      continue
    }
    const found = await findOnPath(name, pathEnv, platform)
    if (found) return found
  }
  return null
}

// The manifest new conversations run on when the user picked one in Settings → Agents; null: auto,
// the first manifest installed.
let chosenBackend: string | null = null

const resolveConnectorBackend = async (): Promise<string | null> => {
  const { manifests } = loadConnectorManifests()
  if (chosenBackend && manifests.some((each) => each.manifest.id === chosenBackend)) return chosenBackend
  return manifests[0]?.manifest.id ?? null
}

export const connector: AgentAdapter = {
  kind: 'connector',
  // Auto takes the first manifest installed (folder-name order); a chosen manifest still there
  // wins, and one removed since falls back to auto.
  chooseBackend: (choice) => { chosenBackend = choice === AUTO_BACKEND ? null : choice },
  resolveBackend: resolveConnectorBackend,
  createDriver: (stageId, options) => {
    const loaded = manifestFor(loadConnectorManifests().manifests, options.backend)
    return new AcpDriver(connectorDialect(loaded), stageId, driverOptions(loaded, options))
  },
  // Lists the models the connector's ACP session offers, as an agent that reports them in its
  // session config does. An agent that reports none has no list to pick from — null, not a failed
  // probe: the picker then follows the agent's own default.
  catalog: async (cwd) => {
    const backend = await resolveConnectorBackend()
    const loaded = manifestFor(loadConnectorManifests().manifests, backend)
    if (!loaded) return null
    const { command, args } = resolveConnectorArgv(loaded.manifest.command, loaded.dir)
    try {
      return await probeChatCatalog(
        new AcpDriver(connectorDialect(loaded), 'catalog', { cwd, extraDirs: [], resume: null, ...(backend ? { backend } : {}) }, true),
        { command, args, env: loaded.manifest.command.env, unsetEnv: loaded.manifest.command.unsetEnv },
        cwd,
        undefined,
        'connector'
      )
    } catch (error) {
      if (error instanceof Rejection && error.reason === 'chat-catalog-empty') return null
      throw error
    }
  },
  command: (launch) => {
    const loaded = manifestFor(loadConnectorManifests().manifests, launch.backend)
    // Nothing to start yet: the launch's prepare refuses below before anything spawns, so this
    // placeholder never runs (a registry probe asks for a command with no manifest installed).
    if (!loaded) return { command: 'antumi-connector', args: [] }
    const { command, args } = resolveConnectorArgv(loaded.manifest.command, loaded.dir)
    return { command, args, env: loaded.manifest.command.env, unsetEnv: loaded.manifest.command.unsetEnv }
  },
  launch: {
    // The connector's own tools are its own: Antumi's MCP server passes through untouched.
    mcp: (server) => server,
    // The manifest must still be there by spawn time: without it a readable refusal, not the
    // placeholder command.
    prepare: async (_stage, _mcp, launch) => {
      requireManifest(launch.backend)
      return {}
    },
    ready: async () => {}
  },
  // The widest set any manifest may offer; permissionModesFor narrows it to what the connector
  // it runs actually declares.
  permissionModes: ['ask', 'auto', 'bypass'],
  permissionModesFor: (backend) => {
    const loaded = manifestFor(loadConnectorManifests().manifests, backend)
    return loaded ? Object.keys(loaded.manifest.modes) : ['ask']
  },
  fallbackMode: 'ask',
  session: { preassignedId: false, folderBound: true, nativeFork: 'none' },
  startTimeoutMs: 60_000,
  // Its approvals come over ACP like any agent's; Antumi's own tools are approved in the chat.
  mcpApproval: 'antumi',
  detect: async (pathEnv, platform) => {
    const { manifests } = loadConnectorManifests()
    if (manifests.length === 0) return { status: 'missing' as const, version: null, path: null, signedIn: null }
    const active = (chosenBackend && manifests.some((each) => each.manifest.id === chosenBackend) ? chosenBackend : null) ?? manifests[0]!.manifest.id
    const runtime = { active, available: manifests.map((each) => each.manifest.id) }
    // A manifest whose agent command is not installed yet cannot start: the check reads missing,
    // and the missing card shows the manifest's own install words.
    let command: string | null = null
    for (const loaded of manifests) {
      command = await findConnectorCommand(loaded, pathEnv, platform)
      if (command) break
    }
    if (!command) return { status: 'missing' as const, version: String(manifests.length), path: null, signedIn: null, runtime }
    return {
      status: 'ok' as const,
      version: String(manifests.length),
      path: command,
      signedIn: null,
      runtime
    }
  },
  // There is nothing to install from a package manager: the folder is the installation.
  installation: () => null
}