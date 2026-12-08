import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Check } from 'lucide-react-native'
import type { TodoGroup, TodoItem } from '@antumi/protocol'
import { addCheck, doneTodoCount, openTodoCount, todoGroupDone, todoSide, withChecks, type TodoCheck, type TodoSide } from '../conversation-todos'
import { t } from '../i18n'
import { checkTodo, watchTodos } from '../session'
import { radius, space, type, useTheme } from '../theme'
import { Sheet } from './sheet'
import { Muted, Segmented, tap } from './ui'

// The conversation's to-dos while its chat is shown, with the user's ticks showing at once and then
// following the computer's answer; a refused tick goes back, and the notice says why.
export function useConversationTodos(id: string, watching: boolean): { groups: TodoGroup[]; tick: (check: TodoCheck) => void } {
  const [listed, setListed] = useState<TodoGroup[]>([])
  const [checks, setChecks] = useState<TodoCheck[]>([])
  useEffect(() => watching ? watchTodos(id, setListed) : undefined, [id, watching])
  const groups = useMemo(() => withChecks(listed, checks), [listed, checks])
  const tick = (check: TodoCheck) => {
    setChecks((current) => addCheck(current, check))
    void checkTodo(id, check.groupId, check.itemId, check.done).then((answer) => {
      if (answer) setListed(answer)
      setChecks((current) => current.filter((each) => each !== check))
    })
  }
  return { groups, tick }
}

function Box({ done, label, onPress, small = false }: { done: boolean; label: string; onPress: (() => void) | null; small?: boolean }) {
  const theme = useTheme()
  const size = small ? 18 : 20
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: done, disabled: !onPress }} disabled={!onPress} hitSlop={10}
      onPress={onPress ? () => { tap(); onPress() } : undefined}
      style={[styles.box, { width: size, height: size, borderColor: done ? theme.accent : theme.borderStrong, backgroundColor: done ? theme.accent : 'transparent', opacity: onPress ? 1 : 0.5 }]}>
      {done ? <Check size={small ? 12 : 14} color={theme.accentText} strokeWidth={3} /> : null}
    </Pressable>
  )
}

// Who an open item falls to, or that it is done: nothing is asked of anyone any more.
function OwnerBadge({ item }: { item: TodoItem }) {
  const theme = useTheme()
  const [label, color, background] = item.done ? [t('stateDone'), theme.success, theme.raised]
    : item.owner === 'agent' ? [t('todoAgentCanDo'), theme.running, theme.runningSoft] : [t('todoNeedsYou'), theme.waiting, theme.waitingSoft]
  return <Text style={[type.meta, styles.badge, { color, backgroundColor: background }]}>{label}</Text>
}

function GroupCard({ group, items, tick }: { group: TodoGroup; items: readonly TodoItem[]; tick: ((check: TodoCheck) => void) | null }) {
  const theme = useTheme()
  const done = todoGroupDone(group)
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <View style={styles.head}>
        <Box done={done} label={t(done ? 'todoGroupMarkUndone' : 'todoGroupMarkDone', { title: group.title })}
          onPress={tick && group.items.length > 0 ? () => tick({ groupId: group.id, itemId: null, done: !done }) : null} />
        <View style={styles.flex}>
          <Text style={[type.rowTitle, styles.strong, { color: done ? theme.text3 : theme.text }]}>{group.title}</Text>
          {group.note ? <Text style={[type.meta, { color: theme.textMuted }]}>{group.note}</Text> : null}
        </View>
        <Text style={[type.meta, { color: theme.text3 }]}>{group.items.filter((item) => item.done).length}/{group.items.length}</Text>
      </View>
      {items.map((item) => (
        <View key={item.id} style={[styles.item, item.done && styles.faded]}>
          <Box small done={item.done} label={t(item.done ? 'todoMarkUndone' : 'todoMarkDone')}
            onPress={tick ? () => tick({ groupId: group.id, itemId: item.id, done: !item.done }) : null} />
          <Text style={[type.secondary, styles.flex, { color: item.done ? theme.text3 : theme.text }, item.done && styles.strike]}>{item.text}</Text>
          <OwnerBadge item={item} />
        </View>
      ))}
    </View>
  )
}

// What is left and what is ticked, a side at a time. tick is null on a phone that only views.
export function TodoSheet({ groups, tick, onClose }: { groups: readonly TodoGroup[]; tick: ((check: TodoCheck) => void) | null; onClose: () => void }) {
  const [side, setSide] = useState<TodoSide>('open')
  const shown = todoSide(groups, side)
  return (
    <Sheet title={t('todoList')} onClose={onClose}>
      <Segmented wide value={side} onChange={setSide} choices={[
        { value: 'open', label: t('todosOpenSide', { count: openTodoCount(groups) }) },
        { value: 'done', label: t('todosDoneSide', { count: doneTodoCount(groups) }) }
      ]} />
      {tick ? null : <Muted>{t('todosViewOnly')}</Muted>}
      {shown.length === 0 ? <Muted center>{t(side === 'done' ? 'todosNoneDone' : 'todosNoneLeft')}</Muted> : null}
      {shown.map(({ group, items }) => <GroupCard key={group.id} group={group} items={items} tick={tick} />)}
      <Muted center>{t('todosEditOnComputer')}</Muted>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontWeight: '600' },
  faded: { opacity: 0.75 },
  strike: { textDecorationLine: 'line-through' },
  card: { borderRadius: radius.group, padding: 14, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingLeft: space.xs },
  box: { borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  badge: { borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1, overflow: 'hidden' }
})
