import { openTodoCount, todoGroupDone, type TodoGroup, type TodoItem } from '@antumi/protocol'

// A conversation's to-dos as the phone shows them (protocol todos.ts): what the agent wrote down for
// the user to do later, and what the user added, in titled groups.

export { openTodoCount, todoGroupDone }

// A computer that lets this phone read them; one without the feature shows none.
export function todosShown(features: readonly string[]): boolean {
  return features.includes('mobile-todos')
}

// Ticking is the operating phone's alone; a phone that only views reads the list.
export function todosTickable(features: readonly string[], operate: boolean): boolean {
  return todosShown(features) && operate
}

export function doneTodoCount(groups: readonly Pick<TodoGroup, 'items'>[]): number {
  return groups.reduce((sum, group) => sum + group.items.filter((item) => item.done).length, 0)
}

// One side of the list: each group with only its items on that side, in order, a group with none
// there left out. The group's own count and box still read the whole group.
export type TodoSide = 'open' | 'done'
export type TodoView = { group: TodoGroup; items: TodoItem[] }

export function todoSide(groups: readonly TodoGroup[], side: TodoSide): TodoView[] {
  const done = side === 'done'
  return groups.flatMap((group) => {
    const items = group.items.filter((item) => item.done === done)
    return items.length > 0 ? [{ group, items }] : []
  })
}

// A tick the computer has not answered yet: one item, or the whole group when itemId is null.
export type TodoCheck = { groupId: string; itemId: string | null; done: boolean }

export function sameCheck(a: TodoCheck, b: Pick<TodoCheck, 'groupId' | 'itemId'>): boolean {
  return a.groupId === b.groupId && a.itemId === b.itemId
}

// The list as the computer last said, with the ticks still on their way laid over it, so a tick
// shows at once; each gives way when the computer answers it.
export function withChecks(groups: readonly TodoGroup[], checks: readonly TodoCheck[]): TodoGroup[] {
  if (checks.length === 0) return [...groups]
  return groups.map((group) => {
    const mine = checks.filter((check) => check.groupId === group.id)
    if (mine.length === 0) return group
    const items = group.items.map((item) => mine.reduce((current, check) =>
      check.itemId === null || check.itemId === item.id ? (current.done === check.done ? current : { ...current, done: check.done }) : current, item))
    return { ...group, items }
  })
}

// The newer of two ticks of the same thing replaces the older; a group's tick replaces its items'.
export function addCheck(checks: readonly TodoCheck[], check: TodoCheck): TodoCheck[] {
  return [...checks.filter((each) => !sameCheck(each, check) && !(check.itemId === null && each.groupId === check.groupId)), check]
}
