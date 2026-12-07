import { conversationAsking, conversationWaiting, type Conversation, type ConversationRequest, type Task } from '@antumi/protocol'
import { t } from './i18n'
import { folderName, isCommandRequest, relativePath, where } from './labels'
import { isListedMobileConversation } from './listed-conversations'

// What waits on the user: the conversations the list puts first, the tasks handed back for review,
// and how each waiting conversation is told and answered. The list, the tab badges and the
// needs-you sheet all read it from here.

export function waitsOnUser(conversation: Conversation): boolean {
  return conversationWaiting(conversation) || conversationAsking(conversation)
}

// Listed conversations waiting on the user, latest first.
export function waitingConversations(conversations: Readonly<Record<string, Conversation>>, tasks: Readonly<Record<string, Pick<Task, 'status'>>>): Conversation[] {
  return Object.values(conversations)
    .filter((conversation) => waitsOnUser(conversation) && isListedMobileConversation(conversation, conversation.taskId ? tasks[conversation.taskId]?.status : undefined))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export function tasksToReview(tasks: Readonly<Record<string, Pick<Task, 'status'>>>): number {
  return Object.values(tasks).filter((task) => task.status === 'review').length
}

// A plain approval answered with allow or deny where it is shown; a plan, or a phone that only
// views, goes to the chat instead.
export function quickAnswer(request: ConversationRequest | null | undefined, operates: boolean): boolean {
  return operates && request?.kind === 'approval' && request.decisions.includes('allow') && request.tool !== null && !/ExitPlanMode|plan/i.test(request.tool)
}

// What the request asks, its paths shown from the project.
export function requestText(conversation: Conversation): string {
  const request = conversation.chat?.request
  return request ? relativePath(request.title, conversation.projectPaths) : t('waitingShort')
}

export function requestIsCommand(conversation: Conversation): boolean {
  return isCommandRequest(conversation.chat?.request?.tool)
}

// Where a waiting conversation comes from: the conversation that delegated it, else its project.
export function waitingContext(conversation: Conversation, caller: Conversation | undefined): string {
  if (caller) return t('delegatedBy', { name: caller.title || where(caller) })
  const project = conversation.projectPaths[0]
  return project ? folderName(project) : where(conversation)
}
