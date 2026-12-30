import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StateCreator } from 'zustand'
import { AddConnectorDialog, openAddConnector } from './AddConnectorDialog'
import { setLocale } from '../i18n'
import { renderToStaticMarkup, TEST_HOST } from '../test-host'

vi.hoisted(() => {
  const matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('window', { antumi: undefined, matchMedia, addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('matchMedia', matchMedia)
  vi.stubGlobal('navigator', { userAgent: 'Mac', platform: 'MacIntel' })
})

vi.mock('zustand', async (importOriginal) => {
  const zustand = await importOriginal<typeof import('zustand')>()
  return { ...zustand, create: <T>() => (initializer: StateCreator<T>) => {
    const store = zustand.create(initializer)
    return Object.assign((selector: (state: T) => unknown) => selector(store.getState()), store)
  } }
})

beforeEach(() => {
  setLocale('zh-CN')
})

describe('AddConnectorDialog', () => {
  it('shows the agent form with an optional icon', () => {
    openAddConnector(TEST_HOST)
    const html = renderToStaticMarkup(createElement(AddConnectorDialog))
    expect(html).toContain('添加接入…')
    expect(html).toContain('图标（可选）')
    expect(html).toContain('选择图片…')
    expect(html).toContain('PNG 或 SVG')
    expect(html).toContain('从文件夹导入…')
  })
})
