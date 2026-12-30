import { afterEach, describe, expect, it } from 'vitest'
import { ADAPTER_PROTOCOL, parseAdapterManifest, type AdapterManifest, type ConnectorInfo } from '../adapter-manifest'
import { agentDescriptor, agentModeText, setConnectorManifests } from './index'

const manifestOf = (extra: Record<string, unknown> = {}): AdapterManifest => {
  const parsed = parseAdapterManifest(JSON.stringify({
    protocol: ADAPTER_PROTOCOL,
    id: 'my-agent',
    label: '我的接入',
    shortLabel: '我的',
    cli: 'my-agent',
    setup: 'provider',
    command: { argv: ['my-agent', 'acp'] },
    modes: {
      ask: { label: '问一下', description: '运行前问' },
      auto: { label: '自己判断', description: '风险时问' },
      bypass: { label: '放行', description: '不问' }
    },
    startModes: ['auto'],
    defaultStartMode: 'auto',
    capabilities: { readOnly: true, bypass: true, autoMode: true, userMcp: false },
    environment: { role: '运行我的接入。', install: '装好 my-agent', signIn: '登录 my-agent' },
    usageWhere: '在我的控制台查看',
    proxyPolicy: 'noProxy',
    translations: {
      en: {
        label: 'My agent',
        shortLabel: 'Mine',
        modes: { ask: { label: 'Ask', description: 'Ask first' } },
        environment: { role: 'Runs my agent.' },
        usageWhere: 'In my console'
      }
    },
    ...extra
  }), '/adapters/my-agent')
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.manifest
}

const infoOf = (manifest: AdapterManifest): ConnectorInfo => ({ id: manifest.id, label: manifest.label, manifest })

afterEach(() => setConnectorManifests([], null))

describe('the connector descriptor follows the installed manifest', () => {
  it('lends label, capabilities, start modes, mode words and environment texts to the connector kind', () => {
    const manifest = manifestOf()
    setConnectorManifests([infoOf(manifest)], manifest.id)
    const zh = agentDescriptor('connector')
    expect(zh.label).toBe('我的接入')
    expect(zh.shortLabel).toBe('我的')
    expect(zh.cli).toBe('my-agent')
    expect(zh.setup).toBe('provider')
    expect(zh.startModes).toEqual(['auto'])
    expect(zh.defaultStartMode).toBe('auto')
    expect(zh.discussionMode).toBe('auto')
    expect(zh.modes.ask).toEqual({ label: '问一下', description: '运行前问' })
    expect(zh.capabilities).toMatchObject({ readOnly: true, bypass: true, autoMode: true, userMcp: false, unattended: false })
    expect(zh.environment).toMatchObject({ role: '运行我的接入。', install: '装好 my-agent', signIn: '登录 my-agent' })
    expect(zh.environment.missing).toBeUndefined()
    expect(zh.usageWhere).toBe('在我的控制台查看')
    expect(zh.proxyPolicy).toBe('noProxy')

    const en = agentDescriptor('connector', 'en')
    expect(en.label).toBe('My agent')
    expect(en.modes.ask).toEqual({ label: 'Ask', description: 'Ask first' })
    expect(en.environment.role).toBe('Runs my agent.')
    expect(en.usageWhere).toBe('In my console')
    expect(agentModeText('connector', 'auto', 'en')?.label).toBe('自己判断')
  })

  it('keeps the generic shell when no manifest is active, and prefers the active one among several', () => {
    expect(agentDescriptor('connector').label).toBe('自定义智能体')
    const first = manifestOf()
    const second = manifestOf({ id: 'other', label: '另一个', modes: { ask: { label: '仅询问' } }, startModes: undefined, defaultStartMode: undefined })
    setConnectorManifests([infoOf(first), infoOf(second)], 'other')
    expect(agentDescriptor('connector').label).toBe('另一个')
    expect(agentDescriptor('connector').startModes).toEqual(['ask'])
    expect(agentDescriptor('connector').defaultStartMode).toBe('ask')
  })
})
