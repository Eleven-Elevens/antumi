import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { ListChecks, ListTodo } from 'lucide-react-native'
import type { ChatItem, Conversation } from '@antumi/protocol'
import { checklistDone, checklistShown, currentStep } from '../agent-checklist'
import { composerBusy } from '../conversation-actions'
import { openTodoCount, todosTickable } from '../conversation-todos'
import { t } from '../i18n'
import { canOperate, useSession } from '../session'
import { space, type, useTheme } from '../theme'
import { ChecklistSteps, useDockFolded } from './chat'
import { TodoSheet, useConversationTodos } from './conversation-todos'
import { Sheet } from './sheet'
import { Card, Chip } from './ui'

type StateItem = Extract<ChatItem, { kind: 'state' }>

// What the conversation has going besides the chat, one chip each, in a row right above the
// composer: its to-dos, and the agent's steps while it works. The row is there only while one of
// them has something, and gives way with the folded dock when the keyboard leaves too little room.
export function ComposerChips({ conversation, state, watching }: { conversation: Conversation; state: StateItem | null; watching: boolean }) {
  const theme = useTheme()
  const features = useSession((s) => s.welcome?.features ?? null)
  const { groups, tick } = useConversationTodos(conversation.id, watching)
  const [open, setOpen] = useState<'todos' | 'checklist' | null>(null)
  const folded = useDockFolded()
  const todos = state?.todos ?? []
  const checklist = checklistShown(todos, composerBusy(conversation))
  const hasTodos = groups.length > 0
  const tickable = todosTickable(features ?? [], canOperate())
  const openCount = openTodoCount(groups)
  const step = currentStep(todos)
  return (
    <>
      {!folded && (hasTodos || checklist) ? (
        <View style={styles.row}>
          {hasTodos ? <Chip small shrink={false} icon={ListTodo} label={t('todoList')} value={openCount > 0 ? String(openCount) : t('todosAllFinished')} onPress={() => setOpen('todos')} /> : null}
          {checklist ? <Chip small icon={ListChecks} value={`${checklistDone(todos)}/${todos.length}${step ? ` · ${step}` : ''}`} onPress={() => setOpen('checklist')} /> : null}
        </View>
      ) : null}
      {open === 'todos' ? <TodoSheet groups={groups} tick={tickable ? tick : null} onClose={() => setOpen(null)} /> : null}
      {open === 'checklist' ? (
        <Sheet title={t('checklistTitle')} onClose={() => setOpen(null)} extra={<Text style={[type.meta, { color: theme.text3 }]}>{checklistDone(todos)}/{todos.length}</Text>}>
          <Card><ChecklistSteps todos={todos} /></Card>
        </Sheet>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingTop: space.xs, overflow: 'hidden' }
})
