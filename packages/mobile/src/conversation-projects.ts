import { conversationProject, type Conversation, type Task } from '@antumi/protocol'
import { folderName } from './labels'

type TaskProjects = Readonly<Record<string, Pick<Task, 'repos'>>>

export function conversationListProject(conversation: Conversation, tasks: TaskProjects): string | undefined {
  // The task keeps its original project while the conversation follows its working directory.
  const task = conversation.taskId ? tasks[conversation.taskId] : undefined
  return task?.repos[0]?.path ?? conversationProject(conversation)
}

// The projects a list can be narrowed to, by folder name, the full path parting the same names.
export function listedProjects(conversations: readonly Conversation[], tasks: TaskProjects, locale: string): string[] {
  const paths = new Set<string>()
  for (const conversation of conversations) {
    const path = conversationListProject(conversation, tasks)
    if (path) paths.add(path)
  }
  return [...paths].sort((a, b) => folderName(a).localeCompare(folderName(b), locale) || a.localeCompare(b, locale))
}
