import type { AgentDescriptor, AgentModeText } from './agent-descriptor'
import { ChatPermissionMode } from '../chat'
import type { UiLocale } from '../localization'
import type { AdapterManifest, AdapterMode, ConnectorInfo } from '../adapter-manifest'

// The connector is the agent installed from outside: one folder per connector under the home's
// adapters directory, each holding a manifest that says what it runs and what it may do
// (docs/ADAPTERS.md). This descriptor is the kind's generic shell — the words a client shows
// before any manifest is read; each manifest supplies its own label, icon and modes at runtime.
const install = '点「添加接入…」选择接入文件夹，或把接入文件夹（manifest.json，可带图标和桥脚本）放进 ~/.antumi/adapters/ 后点刷新'
const installEn = 'Pick a connector folder with Add connector…, or place the folder (manifest.json, with its icon and bridge) in ~/.antumi/adapters/ and refresh'

export const connector: AgentDescriptor = {
  label: '自定义智能体',
  clientRead: 'agent-connector',
  // There is no one command: each manifest names its own. The adapters folder is where they live.
  cli: '~/.antumi/adapters',
  setup: 'first-use',
  // Its backends are the installed connector manifests (backendModes cannot list them).
  dynamicBackends: true,
  // The widest common set: what a conversation may actually pick comes from the manifest of the
  // connector it runs (the adapter's permissionModesFor), never wider than this.
  modes: {
    ask: { label: '询问', description: '运行工具前先询问' },
    auto: { label: '自动', description: '按接入自己的判断运行工具' },
    bypass: { label: '全部放行', description: '运行工具时跳过审批' }
  },
  startModes: ['ask'],
  defaultStartMode: 'ask',
  discussionMode: 'ask',
  readOnlyMode: 'ask',
  capabilities: {
    readOnly: true,
    unattended: false,
    bypass: true,
    autoMode: true,
    pathMentions: false,
    optionsWhileBusy: false,
    skills: false,
    userMcp: true,
    modelProviders: [],
    accounts: false
  },
  environment: {
    role: '运行你放进 ~/.antumi/adapters/ 的第三方智能体：每个文件夹一份 manifest，声明它怎么启动、有哪些模式和权限；标准 ACP 服务直接接，私有协议的带一个桥脚本一起接。',
    install,
    signIn: '按各接入自己的说明登录',
    missing: { status: '还没有接入', hint: '点「添加接入…」选择接入文件夹，或把接入文件夹（manifest.json，可带图标和桥脚本）放进 ~/.antumi/adapters/ 后点刷新' }
  },
  usageWhere: '按接入自己的说明查看',
  translations: { en: {
    label: 'Custom agent',
    modes: {
      ask: { label: 'Ask', description: 'Ask before running a tool' },
      auto: { label: 'Auto', description: 'Run tools as the connector itself judges' },
      bypass: { label: 'Allow all', description: 'Run tools without asking for approval' }
    },
    environment: {
      role: 'Runs a third-party agent you placed in ~/.antumi/adapters/: one manifest per folder says how it starts and what it may do; an ACP service connects directly, a private protocol connects with a bridge script beside it.',
      install: installEn,
      signIn: 'Sign in as each connector says',
      missing: { status: 'Nothing installed yet', hint: 'Pick a connector folder with Add connector…, or place the folder (manifest.json, with its icon and bridge) in ~/.antumi/adapters/ and refresh' }
    },
    usageWhere: 'Check as the connector says'
  } }
}

// The manifests installed on this machine, as the environment reports them, and the id of the one
// the backend choice names. While one is active it lends the descriptor its label, capabilities,
// start modes, mode words and environment texts (docs/ADAPTERS.md); with none set the generic
// shell above stands. Core sets this from its environment check, and each client as the
// environment arrives.
let installed: readonly ConnectorInfo[] = []
let activeId: string | null = null

export function setConnectorManifests(connectors: readonly ConnectorInfo[], active?: string | null): void {
  installed = connectors
  activeId = active ?? null
}

export function activeConnectorManifest(): AdapterManifest | null {
  const active = (activeId ? installed.find((each) => each.id === activeId) : undefined) ?? installed[0]
  return active?.manifest ?? null
}

const modeName = (mode: string): ChatPermissionMode | null => ChatPermissionMode.safeParse(mode).data ?? null

// A manifest's mode words as the descriptor keeps them: description always present, falling back
// to the generic shell's for the mode.
function manifestModeWords(words: Partial<Record<AdapterMode, { label: string; description?: string }>> | undefined, fallback: AgentDescriptor['modes']): Partial<Record<ChatPermissionMode, AgentModeText>> {
  const modes: Partial<Record<ChatPermissionMode, AgentModeText>> = {}
  for (const [mode, text] of Object.entries(words ?? {})) {
    const name = modeName(mode)
    if (!name || !text) continue
    modes[name] = { label: text.label, description: text.description ?? fallback[name]?.description ?? '' }
  }
  return modes
}

// The connector descriptor with the active manifest's declarations applied, in the interface's
// language: everything a manifest says replaces the generic shell's reading of it.
export function connectorDescriptor(base: AgentDescriptor, locale: UiLocale): AgentDescriptor {
  const manifest = activeConnectorManifest()
  if (!manifest) return base
  const en = locale === 'en' ? manifest.translations?.en : undefined
  const offered = Object.keys(manifest.modes).flatMap((mode) => modeName(mode) ?? [])
  const startModes = (manifest.startModes ?? (manifest.defaultStartMode ? [manifest.defaultStartMode] : offered.length ? offered : base.startModes)).flatMap((mode) => modeName(mode) ?? [])
  const defaultStartMode = modeName(manifest.defaultStartMode ?? '') ?? startModes[0] ?? base.defaultStartMode
  const words = { ...manifestModeWords(manifest.modes, base.modes), ...manifestModeWords(en?.modes, base.modes) }
  // A manifest is installed, so the shell's "nothing installed yet" no longer holds.
  const { missing: _missing, ...shell } = base.environment
  const shortLabel = en?.shortLabel ?? manifest.shortLabel
  return {
    ...base,
    label: en?.label ?? manifest.label,
    ...(shortLabel ? { shortLabel } : {}),
    cli: manifest.cli,
    setup: manifest.setup,
    modes: Object.keys(words).length > 0 ? words : base.modes,
    startModes,
    defaultStartMode,
    discussionMode: startModes.includes('ask') ? 'ask' : defaultStartMode,
    readOnlyMode: offered.includes('readOnly') ? 'readOnly' : defaultStartMode,
    capabilities: {
      ...base.capabilities,
      readOnly: manifest.capabilities.readOnly,
      unattended: manifest.capabilities.unattended,
      bypass: manifest.capabilities.bypass,
      autoMode: manifest.capabilities.autoMode,
      pathMentions: manifest.capabilities.pathMentions,
      optionsWhileBusy: manifest.capabilities.optionsWhileBusy,
      skills: manifest.capabilities.skills,
      userMcp: manifest.capabilities.userMcp,
      accounts: manifest.capabilities.accounts,
      modelProviders: manifest.capabilities.modelProviders,
      ...(manifest.capabilities.keepsOwnMemory ? { keepsOwnMemory: true as const } : {})
    },
    environment: { ...shell, ...manifest.environment, ...(en?.environment ?? {}) },
    usageWhere: en?.usageWhere ?? manifest.usageWhere ?? base.usageWhere,
    ...(manifest.proxyPolicy ? { proxyPolicy: manifest.proxyPolicy } : {})
  }
}