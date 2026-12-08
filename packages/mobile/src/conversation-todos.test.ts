import { describe, expect, it } from 'vitest'
import type { TodoGroup } from '@antumi/protocol'
import { addCheck, doneTodoCount, openTodoCount, todoGroupDone, todoSide, todosShown, todosTickable, withChecks } from './conversation-todos'

const item = (id: string, done: boolean, owner: 'user' | 'agent' = 'user') => ({ id, text: id, owner, done, createdAt: 1, doneAt: done ? 2 : null })
const group = (id: string, items: ReturnType<typeof item>[]): TodoGroup => ({ id, title: id, note: null, items, createdAt: 1, updatedAt: 1 })

const groups = [
  group('g1', [item('a', false), item('b', true, 'agent'), item('c', false, 'agent')]),
  group('g2', [item('d', true), item('e', true)])
]

describe('a conversation\'s to-dos on the phone', () => {
  it('counts what is open and what is done', () => {
    expect(openTodoCount(groups)).toBe(2)
    expect(doneTodoCount(groups)).toBe(3)
    expect(todoGroupDone(groups[1]!)).toBe(true)
  })

  it('splits open and done, keeping each group with its items on that side', () => {
    expect(todoSide(groups, 'open').map(({ group, items }) => [group.id, items.map((each) => each.id)])).toEqual([['g1', ['a', 'c']]])
    expect(todoSide(groups, 'done').map(({ group, items }) => [group.id, items.map((each) => each.id)])).toEqual([['g1', ['b']], ['g2', ['d', 'e']]])
  })

  it('lets only an operating phone tick, and only where the computer offers them', () => {
    expect(todosShown(['mobile-todos'])).toBe(true)
    expect(todosShown([])).toBe(false)
    expect(todosTickable(['mobile-todos'], true)).toBe(true)
    expect(todosTickable(['mobile-todos'], false)).toBe(false)
    expect(todosTickable([], true)).toBe(false)
  })

  it('lays ticks on their way over the list, an item or a whole group', () => {
    const one = withChecks(groups, [{ groupId: 'g1', itemId: 'a', done: true }])
    expect(one[0]!.items.map((each) => each.done)).toEqual([true, true, false])
    expect(one[1]).toBe(groups[1])
    const whole = withChecks(groups, [{ groupId: 'g2', itemId: null, done: false }])
    expect(whole[1]!.items.every((each) => !each.done)).toBe(true)
    expect(withChecks(groups, [])).toEqual(groups)
  })

  it('keeps one tick per thing, a group\'s replacing its items\'', () => {
    let checks = addCheck([], { groupId: 'g1', itemId: 'a', done: true })
    checks = addCheck(checks, { groupId: 'g1', itemId: 'a', done: false })
    expect(checks).toEqual([{ groupId: 'g1', itemId: 'a', done: false }])
    checks = addCheck(checks, { groupId: 'g1', itemId: null, done: true })
    expect(checks).toEqual([{ groupId: 'g1', itemId: null, done: true }])
  })
})
