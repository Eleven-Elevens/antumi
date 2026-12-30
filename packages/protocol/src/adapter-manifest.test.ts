import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { ADAPTER_PROTOCOL, AdapterIndex, parseAdapterManifest } from './adapter-manifest'

// A manifest is only as good as the agents it can express: these two are the built-in Doubao and
// Raccoon agents written the way an outside connector would write them, and they must parse to
// everything their descriptors say that a manifest may say.
const doubaoManifest = {
  protocol: ADAPTER_PROTOCOL,
  id: 'doubao',
  label: '豆包',
  cli: 'doubao',
  // Doubao's own ACP service lacks a model catalog RPC, so the connector ships a bridge beside
  // its manifest; a path-shaped argv entry resolves in the manifest's folder.
  command: { argv: ['node', './doubao-acp-wrap.mjs'], env: { DOUBAO_CLI_NO_UPDATE_CHECK: '1' } },
  modes: {
    ask: { label: '始终询问', description: '运行工具前先询问' },
    auto: { label: '有风险时询问', description: '命令和文件修改由豆包判断有风险时才询问，其他工具运行前询问' },
    bypass: { label: '全部放行', description: '运行工具时跳过审批' }
  },
  startModes: ['ask', 'auto'],
  defaultStartMode: 'ask',
  capabilities: { bypass: true, autoMode: true, userMcp: false },
  environment: {
    role: '通过 doubao acp serve 运行本机的豆包 CLI。',
    install: 'npm install -g @bytedance/doubao-cli',
    signIn: '在终端运行 doubao login',
    verifyNativeModels: true
  },
  usageWhere: '在豆包中查看',
  proxyPolicy: 'noProxy',
  icon: 'doubao.png',
  translations: { en: { label: 'Doubao', usageWhere: 'Check in Doubao' } }
}

const raccoonManifest = {
  protocol: ADAPTER_PROTOCOL,
  id: 'raccoon',
  label: '小浣熊',
  cli: 'box-agent-acp',
  command: { argv: ['node', 'raccoon-bridge.mjs'] },
  modes: {
    ask: { label: '默认', description: '在项目里工作，访问项目以外的文件或执行危险命令前先询问' },
    auto: { label: '不限文件', description: '可访问任何文件，执行危险命令前仍先询问' },
    bypass: { label: '完全访问', description: '跳过所有权限检查' }
  },
  startModes: ['ask', 'auto'],
  defaultStartMode: 'ask',
  capabilities: { keepsOwnMemory: true, bypass: true, autoMode: true, userMcp: true, skills: false },
  environment: {
    role: '运行商汤小浣熊桌面版自带的 box-agent，用小浣熊的登录和模型。',
    install: '安装商汤小浣熊桌面版（xiaohuanxiong.com）；Linux 上把 box-agent-acp 放进 PATH',
    signIn: '打开商汤小浣熊桌面版并登录',
    verifyNativeModels: true
  },
  usageWhere: '在小浣熊中查看',
  proxyPolicy: 'noProxy'
}

describe('adapter manifests', () => {
  it('expresses the built-in Doubao connector', () => {
    const parsed = parseAdapterManifest(JSON.stringify(doubaoManifest), '/adapters/doubao')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.manifest.id).toBe('doubao')
    expect(parsed.manifest.label).toBe('豆包')
    expect(parsed.manifest.setup).toBe('account')
    expect(parsed.manifest.defaultStartMode).toBe('ask')
    expect(parsed.manifest.capabilities).toMatchObject({ bypass: true, autoMode: true, userMcp: false, unattended: false, skills: false })
    expect(parsed.manifest.environment.verifyNativeModels).toBe(true)
    expect(parsed.manifest.proxyPolicy).toBe('noProxy')
    expect(parsed.manifest.translations?.en?.label).toBe('Doubao')
  })

  it('expresses the built-in Raccoon connector, and fills the careful defaults', () => {
    const parsed = parseAdapterManifest(JSON.stringify(raccoonManifest), '/adapters/raccoon')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.manifest.capabilities).toMatchObject({ keepsOwnMemory: true, bypass: true, autoMode: true, userMcp: true, skills: false, readOnly: false, accounts: false, pathMentions: false, optionsWhileBusy: false, unattended: false })
    expect(parsed.manifest.capabilities.modelProviders).toEqual([])
    expect(parsed.manifest.command.env).toEqual({})
    expect(parsed.manifest.command.unsetEnv).toEqual([])
  })

  it('accepts a minimal connector: a native ACP service and nothing else', () => {
    const parsed = parseAdapterManifest(JSON.stringify({
      protocol: ADAPTER_PROTOCOL,
      id: 'tiny',
      label: 'Tiny',
      cli: 'tiny',
      command: { argv: ['tiny', 'acp'] },
      modes: { ask: { label: 'Ask' } },
      environment: { role: 'Runs Tiny over ACP.', install: 'npm i -g tiny', signIn: 'tiny login' }
    }), '/adapters/tiny')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.manifest.modes.ask).toEqual({ label: 'Ask' })
    expect(parsed.manifest.startModes).toBeUndefined()
    expect(parsed.manifest.capabilities.bypass).toBe(false)
    expect(parsed.manifest.capabilities.userMcp).toBe(true)
    expect(parsed.manifest.icon).toBeUndefined()
  })

  it('refuses a manifest of another protocol version', () => {
    const parsed = parseAdapterManifest(JSON.stringify({ ...doubaoManifest, protocol: 'antumi-adapter/2' }), '/adapters/doubao')
    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    expect(parsed.error).toContain('/adapters/doubao')
    expect(parsed.error).toContain('protocol')
  })

  it('refuses what a conversation could not start in, or offers inconsistently', () => {
    // Doubao's manifest offers ask, auto and bypass — not plan, so starting in plan is refused.
    const starts = parseAdapterManifest(JSON.stringify({ ...doubaoManifest, startModes: ['plan'], defaultStartMode: 'plan' }), '/adapters/doubao')
    expect(starts.ok).toBe(false)
    if (starts.ok) return
    expect(starts.error).toContain("starts in 'plan'")
    const undecided = parseAdapterManifest(JSON.stringify({ ...doubaoManifest, startModes: undefined, defaultStartMode: undefined, modes: { ask: { label: 'Ask' }, auto: { label: 'Auto' } } }), '/adapters/doubao')
    expect(undecided.ok).toBe(false)
  })

  it('maps its modes to the agent\'s session modes, and refuses a mapping for a mode it does not offer', () => {
    const parsed = parseAdapterManifest(JSON.stringify({ ...doubaoManifest, modeValues: { ask: 'default', auto: 'acceptEdits', bypass: 'yolo' } }), '/adapters/doubao')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.manifest.modeValues).toEqual({ ask: 'default', auto: 'acceptEdits', bypass: 'yolo' })
    const unknown = parseAdapterManifest(JSON.stringify({ ...doubaoManifest, modeValues: { plan: 'plan' } }), '/adapters/doubao')
    expect(unknown.ok).toBe(false)
    if (unknown.ok) return
    expect(unknown.error).toContain("modeValues names 'plan'")
  })

  it('refuses malformed manifests with the folder and the first problem', () => {
    const broken = parseAdapterManifest('{ not json', '/adapters/broken')
    expect(broken.ok).toBe(false)
    if (broken.ok) return
    expect(broken.error).toContain('/adapters/broken')
    const upper = parseAdapterManifest(JSON.stringify({ ...doubaoManifest, id: 'Doubao_Work' }), '/adapters/broken')
    expect(upper.ok).toBe(false)
    if (upper.ok) return
    expect(upper.error).toContain('id')
    const shell = parseAdapterManifest(JSON.stringify({ ...doubaoManifest, command: { argv: [] } }), '/adapters/broken')
    expect(shell.ok).toBe(false)
    const icon = parseAdapterManifest(JSON.stringify({ ...doubaoManifest, icon: '../evil.png' }), '/adapters/broken')
    expect(icon.ok).toBe(false)
    const longId = parseAdapterManifest(JSON.stringify({ ...doubaoManifest, id: 'a'.repeat(41) }), '/adapters/broken')
    expect(longId.ok).toBe(false)
  })

  it('validates the community index in the repository', async () => {
    const text = await readFile(new URL('../../../community/adapters/index.json', import.meta.url), 'utf8')
    const index = AdapterIndex.parse(JSON.parse(text))
    expect(index.version).toBe(1)
    expect(index.adapters).toEqual([])
  })

  it('validates the connector template manifest in the repository', async () => {
    const text = await readFile(new URL('../../../templates/connector/manifest.json', import.meta.url), 'utf8')
    const parsed = parseAdapterManifest(text, '/adapters/example-connector')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.manifest.id).toBe('example-connector')
    expect(parsed.manifest.command.argv).toEqual(['node', './bridge.mjs', 'node', './private-agent.mjs'])
  })
})