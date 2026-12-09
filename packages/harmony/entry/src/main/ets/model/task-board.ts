import type { Task } from './task'

// How the 任务 tab lays out the board, as the Android app's task-board.ts: what is back for review
// first, then what runs, then what is still to start; finished and given-up tasks fold together at
// the end. Each latest first.

export interface TaskSections {
  review: Task[]
  running: Task[]
  pending: Task[]
  finished: Task[]
}

export function taskSections(tasks: Iterable<Task>): TaskSections {
  const sections: TaskSections = { review: [], running: [], pending: [], finished: [] }
  const all: Task[] = []
  for (const task of tasks) all.push(task)
  all.sort((a: Task, b: Task) => b.updatedAt - a.updatedAt)
  for (const task of all) {
    if (task.status === 'review') sections.review.push(task)
    else if (task.status === 'running') sections.running.push(task)
    else if (task.status === 'pending') sections.pending.push(task)
    else sections.finished.push(task)
  }
  return sections
}

export function tasksToReview(tasks: Iterable<Task>): number {
  let count = 0
  for (const task of tasks) {
    if (task.status === 'review') count += 1
  }
  return count
}

// The fold's own line says 已完成 when every finished task was accepted, 已结束 when some were given up.
export function allAccepted(finished: Task[]): boolean {
  return finished.every((task: Task) => task.status === 'done')
}

// Pending tasks shown before the rest fold behind a row, and finished ones per tap on theirs.
export const PENDING_SHOWN = 5
export const FINISHED_SHOWN = 30
