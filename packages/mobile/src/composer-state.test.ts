import { describe, expect, it } from 'vitest'
import { composerAction, composerShape } from './composer-state'

const empty = { text: '', images: 0, files: 0, uploading: false }

describe('chat composer', () => {
  it('is a pill only while idle and empty', () => {
    expect(composerShape(empty, false)).toBe('pill')
    expect(composerShape({ ...empty, text: '   ' }, false)).toBe('pill')
    expect(composerShape(empty, true)).toBe('box')
    expect(composerShape({ ...empty, text: 'hi' }, false)).toBe('box')
    expect(composerShape({ ...empty, images: 1 }, false)).toBe('box')
    expect(composerShape({ ...empty, uploading: true }, false)).toBe('box')
  })

  it('offers stop only while busy with nothing written', () => {
    expect(composerAction(empty, true)).toBe('stop')
    expect(composerAction({ ...empty, files: 1 }, true)).toBe('send')
    expect(composerAction({ ...empty, text: 'next' }, true)).toBe('send')
    expect(composerAction(empty, false)).toBe('send')
  })
})
