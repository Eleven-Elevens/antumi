import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { ChevronUp, CircleHelp, ShieldAlert } from 'lucide-react-native'
import type { Conversation } from '@antumi/protocol'
import { ago, t } from '../i18n'
import { where } from '../labels'
import { push } from '../navigation'
import { canOperate, respond, useSession } from '../session'
import { mono, radius, space, type, useTheme } from '../theme'
import { quickAnswer, requestIsCommand, requestText, waitingContext, waitingConversations } from '../waiting-items'
import { Sheet } from './sheet'
import { AgentAvatar, Button, confirmTap, tap } from './ui'

// Conversations waiting on the user, answered where they are shown: a card in the conversation
// list, and the needs-you bar over the other tabs with its sheet.

export function useWaitingConversations(): Conversation[] {
  const conversations = useSession((s) => s.conversations)
  const tasks = useSession((s) => s.tasks)
  return useMemo(() => waitingConversations(conversations, tasks), [conversations, tasks])
}

// Allow or deny a plain approval in place, as the chat would.
function useQuickAnswer(conversation: Conversation) {
  const [busy, setBusy] = useState<'allow' | 'deny' | null>(null)
  const request = conversation.chat?.request ?? null
  const quick = quickAnswer(request, canOperate())
  const answer = async (decision: 'allow' | 'deny') => {
    if (!request) return
    confirmTap()
    setBusy(decision)
    await respond(conversation.id, request.requestId, decision)
    setBusy(null)
  }
  return { quick, busy, answer }
}

function useCaller(conversation: Conversation): Conversation | undefined {
  return useSession((s) => conversation.parentConversationId ? s.conversations[conversation.parentConversationId] : undefined)
}

const open = (conversation: Conversation) => push({ name: 'chat', id: conversation.id })

// A waiting conversation as a card in the list: what it asks, and for a plain approval the answer.
export function WaitingCard({ conversation, snippet, onActions }: { conversation: Conversation; snippet?: string; onActions?: () => void }) {
  const theme = useTheme()
  const { quick, busy, answer } = useQuickAnswer(conversation)
  const request = conversation.chat?.request ?? null
  const context = waitingContext(conversation, useCaller(conversation))
  return (
    <Pressable onLongPress={onActions} onPress={() => { tap(); open(conversation) }} style={({ pressed }) => [styles.card, { backgroundColor: theme.surface, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.head}>
        <AgentAvatar agent={conversation.agent} size={34} status="waiting" />
        <View style={styles.flex}>
          <Text style={[type.rowTitle, { color: theme.text }]} numberOfLines={1}>{conversation.title || t('untitled')}</Text>
          <Text style={[type.meta, { color: theme.text3 }]} numberOfLines={1}>{context} · {ago(conversation.updatedAt)}</Text>
        </View>
      </View>
      {snippet ? <Text style={[type.rowSub, { color: theme.textMuted }]} numberOfLines={2}>{snippet}</Text> : null}
      <View style={[styles.ask, { backgroundColor: theme.waitingSoft }]}>
        <Text style={[type.sectionLabel, { color: theme.waiting }]}>{request?.kind === 'question' ? t('asksYou') : t('needsApproval')}</Text>
        <Text style={[type.rowSub, { color: theme.text }, requestIsCommand(conversation) && styles.command]} numberOfLines={3}>{requestText(conversation)}</Text>
      </View>
      {quick ? (
        <View style={styles.buttons}>
          <Button label={t('deny')} busy={busy === 'deny'} onPress={() => void answer('deny')} style={styles.flex} />
          <Button label={t('allow')} kind="primary" busy={busy === 'allow'} onPress={() => void answer('allow')} style={styles.flex} />
        </View>
      ) : null}
    </Pressable>
  )
}

// One waiting conversation in the needs-you sheet.
function NeedsYouCard({ conversation, onOpen }: { conversation: Conversation; onOpen: () => void }) {
  const theme = useTheme()
  const { quick, busy, answer } = useQuickAnswer(conversation)
  const caller = useCaller(conversation)
  const question = conversation.chat?.request?.kind === 'question'
  const command = requestIsCommand(conversation)
  const Glyph = question ? CircleHelp : ShieldAlert
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <View style={styles.kicker}>
        <Glyph size={14} color={theme.waiting} strokeWidth={2.2} />
        <Text style={[type.sectionLabel, { color: theme.waiting }]}>{question ? t('asksYou') : t('needsApproval')}</Text>
      </View>
      <View style={styles.titles}>
        <Text style={[type.rowTitle, styles.strong, { color: theme.text }]} numberOfLines={1}>{conversation.title || t('untitled')}</Text>
        <Text style={[type.meta, { color: theme.text3 }]} numberOfLines={1}>{caller ? waitingContext(conversation, caller) : where(conversation)}</Text>
      </View>
      {command ? (
        <Text style={[styles.commandBox, { backgroundColor: theme.raised, color: theme.text }]} numberOfLines={3}>{requestText(conversation)}</Text>
      ) : (
        <Text style={[type.rowTitle, styles.request, { color: theme.text }]} numberOfLines={4}>{requestText(conversation)}</Text>
      )}
      {quick ? (
        <View style={styles.buttons}>
          <Button label={t('deny')} busy={busy === 'deny'} onPress={() => void answer('deny')} style={styles.flex} />
          <Button label={t('allow')} kind="primary" busy={busy === 'allow'} onPress={() => void answer('allow')} style={styles.flex} />
        </View>
      ) : question && canOperate() ? (
        <Button label={t('answer')} kind="primary" wide onPress={onOpen} />
      ) : null}
      {quick || !(question && canOperate()) ? (
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => { tap(); onOpen() }} style={styles.link}>
          <Text style={[type.rowSub, styles.strong, { color: theme.accent }]}>{t('openConversation')}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

// The capsule floating over a tab's bottom while something waits on the user; tapped, the sheet of
// everything waiting. bottom: its distance from the screen's bottom edge.
export function NeedsYouBar({ bottom }: { bottom: number }) {
  const theme = useTheme()
  const waiting = useWaitingConversations()
  const [opened, setOpened] = useState(false)
  // Answered the last one: nothing left to show.
  useEffect(() => { if (waiting.length === 0) setOpened(false) }, [waiting.length])
  const first = waiting[0]
  if (!first) return null
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t('waitingOnYou', { count: waiting.length })} onPress={() => { tap(); setOpened(true) }}
        style={({ pressed }) => [styles.bar, { bottom, backgroundColor: theme.surface, borderColor: theme.border, shadowColor: theme.shadow, opacity: pressed ? 0.9 : 1 }]}>
        <View style={[styles.glyph, { backgroundColor: theme.waiting }]}><Text style={[styles.glyphText, { color: theme.onStatus }]}>?</Text></View>
        <Text style={[type.rowSub, styles.strong, { color: theme.text }]}>{t('waitingOnYou', { count: waiting.length })}</Text>
        <Text style={[type.rowSub, styles.flex, { color: theme.textMuted }]} numberOfLines={1}>{first.title || t('untitled')} · {requestText(first)}</Text>
        <ChevronUp size={16} color={theme.text3} />
      </Pressable>
      {opened ? <NeedsYouSheet waiting={waiting} onClose={() => setOpened(false)} /> : null}
    </>
  )
}

function NeedsYouSheet({ waiting, onClose }: { waiting: readonly Conversation[]; onClose: () => void }) {
  return (
    <Sheet title={t('needsYouTitle', { count: waiting.length })} onClose={onClose}>
      {waiting.map((conversation) => <NeedsYouCard key={conversation.id} conversation={conversation} onOpen={() => { onClose(); open(conversation) }} />)}
    </Sheet>
  )
}

export const NEEDS_YOU_HEIGHT = 44

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontWeight: '600' },
  card: { borderRadius: radius.group, padding: 14, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  ask: { borderRadius: radius.control, padding: space.md, gap: 2 },
  buttons: { flexDirection: 'row', gap: space.sm },
  command: { fontFamily: mono, fontSize: 13 },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: -6 },
  titles: { gap: 2 },
  request: { fontWeight: '400', lineHeight: 22 },
  commandBox: { fontFamily: mono, fontSize: 13, lineHeight: 18, borderRadius: radius.tile, paddingHorizontal: space.md, paddingVertical: 9 },
  link: { alignSelf: 'flex-end' },
  bar: {
    position: 'absolute', left: space.md, right: space.md, height: NEEDS_YOU_HEIGHT, borderRadius: radius.floating, borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: 14,
    elevation: 6, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 1, shadowRadius: 20
  },
  glyph: { width: 16, height: 16, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  glyphText: { fontSize: 11, lineHeight: 14, fontWeight: '700' }
})
