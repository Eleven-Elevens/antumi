import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, Image, Linking, Platform, Pressable, RefreshControl, StyleSheet, Text, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { ChevronDown, ChevronLeft, ChevronRight, CloudOff, type LucideIcon } from 'lucide-react-native'
import type { AgentKind } from '@antumi/protocol'
import { ago, t } from '../i18n'
import { push } from '../navigation'
import { computerOf, connect, dismissNotice, useSession } from '../session'
import { bars, radius, space, type, useTheme } from '../theme'
import { AgentMark } from './agent-mark'

// The pieces every screen is built of.

export const tap = () => void Haptics.selectionAsync().catch(() => {})
export const confirmTap = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})

// A round 36pt control on the raised fill, as header actions are.
export function IconButton({ icon: Icon, label, onPress, disabled = false }: { icon: LucideIcon; label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        tap()
        onPress()
      }}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: theme.raised, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <Icon size={20} color={theme.text} strokeWidth={1.9} />
    </Pressable>
  )
}

// A small rounded control inside a composer: what something is set to, tapped to change or toggle it.
// shrink: gives up width to its neighbours when the row is tight, cutting its label short.
export function Chip({ icon: Icon, label, onPress, active = false, chevron = false, shrink = true }: { icon: LucideIcon; label: string; onPress: () => void; active?: boolean; chevron?: boolean; shrink?: boolean }) {
  const theme = useTheme()
  const color = active ? theme.primaryText : theme.text
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={() => {
        tap()
        onPress()
      }}
      style={({ pressed }) => [styles.chip, !shrink && styles.chipFixed, { backgroundColor: active ? theme.primary : theme.raised, opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon size={16} color={active ? color : theme.textMuted} strokeWidth={1.9} />
      <Text style={[type.caption, styles.chipText, { color }]} numberOfLines={1}>{label}</Text>
      {chevron ? <ChevronDown size={14} color={active ? color : theme.textMuted} /> : null}
    </Pressable>
  )
}

type ScreenProps = {
  title: string
  subtitle?: ReactNode
  // A page title under the bar instead of one in it.
  large?: boolean
  onBack?: () => void
  actions?: ReactNode
  children: ReactNode
  // Content that scrolls; false for a screen that lays itself out (the chat).
  scroll?: boolean
  onRefresh?: () => Promise<void>
  // Scrolled to near the bottom: a list showing part of what it has shows more.
  onEndReached?: () => void
  // false for a screen about the app rather than the computer, which its link says nothing to.
  linkBanner?: boolean
}

// A pushed screen: a 52pt bar with back, its title and actions, over the content.
export function Screen({ title, subtitle, large = false, onBack, actions, children, scroll = true, onRefresh, onEndReached, linkBanner = true }: ScreenProps) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const header = (
    <View style={[styles.bar, { marginTop: insets.top }]}>
      {onBack ? <IconButton icon={ChevronLeft} label={t('back')} onPress={onBack} /> : null}
      <View style={styles.barTitle}>
        {large ? null : (
          <>
            <Text style={[type.navTitle, { color: theme.text }]} numberOfLines={1}>{title}</Text>
            {subtitle ? <View>{typeof subtitle === 'string' ? <Text style={[type.meta, { color: theme.text3 }]} numberOfLines={1}>{subtitle}</Text> : subtitle}</View> : null}
          </>
        )}
      </View>
      <View style={styles.barActions}>{actions}</View>
    </View>
  )
  const heading = large ? (
    <View style={styles.largeHeading}>
      <Text style={[type.pageTitle, { color: theme.text }]} numberOfLines={1}>{title}</Text>
      {subtitle ? (typeof subtitle === 'string' ? <Text style={[type.rowSub, { color: theme.textMuted }]}>{subtitle}</Text> : subtitle) : null}
    </View>
  ) : null
  return (
    <View style={[styles.screen, { backgroundColor: theme.bg }]}>
      {header}
      {scroll ? (
        <ScrollBody onRefresh={onRefresh} onEndReached={onEndReached} bottom={insets.bottom + space.xxl}>
          {heading}
          {linkBanner ? <LinkBanner /> : null}
          {children}
        </ScrollBody>
      ) : (
        <View style={styles.fill}>
          {linkBanner ? <LinkBanner inset /> : null}
          {children}
        </View>
      )}
      <NoticeToast bottom={insets.bottom + 96} />
    </View>
  )
}

// The scrolling body of a screen or a tab: pull to refresh, more rows near the end, and room under
// the last row (bottom) for whatever floats over it.
export function ScrollBody({ children, onRefresh, onEndReached, bottom }: { children: ReactNode; onRefresh?: () => Promise<void>; onEndReached?: () => void; bottom: number }) {
  const theme = useTheme()
  const [refreshing, setRefreshing] = useState(false)
  const refresh = onRefresh ? async () => {
    setRefreshing(true)
    await onRefresh().finally(() => setRefreshing(false))
  } : undefined
  return (
    <KeyboardAwareScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.body, { paddingBottom: bottom }]}
      onScroll={onEndReached ? ({ nativeEvent: { layoutMeasurement, contentOffset, contentSize } }) => {
        if (layoutMeasurement.height + contentOffset.y >= contentSize.height - END_REACHED) onEndReached()
      } : undefined}
      scrollEventThrottle={onEndReached ? 100 : undefined}
      refreshControl={refresh ? <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={theme.textMuted} colors={[theme.text]} /> : undefined}
    >
      {children}
    </KeyboardAwareScrollView>
  )
}

export function Button({ label, onPress, kind = 'secondary', icon: Icon, disabled = false, busy = false, wide = false, style }: {
  label: string
  onPress: () => void
  // primary: the neutral main action; brand: only for sending; ghost: a link; danger: destructive.
  kind?: 'primary' | 'secondary' | 'brand' | 'ghost' | 'danger'
  icon?: LucideIcon
  disabled?: boolean
  busy?: boolean
  wide?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const theme = useTheme()
  const background = kind === 'primary' ? theme.primary : kind === 'brand' ? theme.accent : kind === 'ghost' ? 'transparent' : theme.raised
  const color = kind === 'primary' ? theme.primaryText : kind === 'brand' ? theme.accentText : kind === 'danger' ? theme.danger : kind === 'ghost' ? theme.accent : theme.text
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={() => {
        tap()
        onPress()
      }}
      style={({ pressed }) => [styles.button, wide && styles.buttonWide, { backgroundColor: background, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }, style]}
    >
      {busy ? <ActivityIndicator color={color} /> : (
        <>
          {Icon ? <Icon size={18} color={color} strokeWidth={2} /> : null}
          <Text style={[styles.buttonText, { color }]}>{label}</Text>
        </>
      )}
    </Pressable>
  )
}

// How close to the bottom counts as reaching it: about a screen's worth of rows still to come.
const END_REACHED = 600

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme()
  return <View style={[styles.card, { backgroundColor: theme.surface }, style]}>{children}</View>
}

// A row's place in its group: rows after the first draw the hairline above them.
const RowIndex = createContext(0)

// Rows in one rounded card, divided by hairlines that start where the text does.
export function ListGroup({ children, title, count, footer }: { children: ReactNode; title?: string; count?: number; footer?: string }) {
  const theme = useTheme()
  const rows = (Array.isArray(children) ? children : [children]).flat().filter(Boolean)
  return (
    <View style={styles.group}>
      {title ? <SectionLabel title={title} count={count} /> : null}
      <View style={[styles.groupCard, { backgroundColor: theme.surface }]}>
        {rows.map((row, index) => <RowIndex.Provider key={index} value={index}>{row}</RowIndex.Provider>)}
      </View>
      {footer ? <Text style={[type.meta, styles.groupFooter, { color: theme.text3 }]}>{footer}</Text> : null}
    </View>
  )
}

// The hairline above a row in a group, from where its text starts (inset) to the right edge.
export function RowDivider({ inset }: { inset: number }) {
  const theme = useTheme()
  const index = useContext(RowIndex)
  if (index === 0) return null
  return <View pointerEvents="none" style={[styles.divider, { left: inset, backgroundColor: theme.border }]} />
}

export function ListRow({ leading, title, subtitle, subtitleTone, subtitleLines = 1, trailing, onPress, onLongPress, chevron = Boolean(onPress) }: {
  leading?: ReactNode
  title: string
  subtitle?: string | null
  subtitleTone?: 'muted' | 'waiting' | 'running' | 'danger'
  subtitleLines?: number
  trailing?: ReactNode
  onPress?: () => void
  onLongPress?: () => void
  chevron?: boolean
}) {
  const theme = useTheme()
  const tone = subtitleTone === 'waiting' ? theme.waiting : subtitleTone === 'running' ? theme.running : subtitleTone === 'danger' ? theme.danger : theme.textMuted
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onLongPress={onLongPress}
      onPress={onPress ? () => {
        tap()
        onPress()
      } : undefined}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.press : 'transparent' }]}
    >
      <RowDivider inset={leading ? ROW_TEXT_INSET : ROW_PADDING} />
      {leading ? <View style={styles.rowLeading}>{leading}</View> : null}
      <View style={styles.rowMain}>
        <Text style={[type.rowTitle, { color: theme.text }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={[type.rowSub, { color: tone }]} numberOfLines={subtitleLines}>{subtitle}</Text> : null}
      </View>
      {trailing}
      {chevron ? <ChevronRight size={16} color={theme.text3} /> : null}
    </Pressable>
  )
}

// A row's side padding, and where its text starts after a leading icon or avatar.
export const ROW_PADDING = 14
const ROW_LEADING = 40
export const ROW_TEXT_INSET = ROW_PADDING + ROW_LEADING + space.md

export function SectionLabel({ title, count, right }: { title: string; count?: number; right?: ReactNode }) {
  const theme = useTheme()
  return (
    <View style={styles.sectionLabel}>
      <Text style={[type.sectionLabel, { color: theme.text3 }]}>{count !== undefined ? `${title} · ${count}` : title}</Text>
      <View style={styles.fill} />
      {right}
    </View>
  )
}

export function Muted({ children, center = false }: { children: ReactNode; center?: boolean }) {
  const theme = useTheme()
  return <Text style={[type.secondary, { color: theme.textMuted }, center && styles.center]}>{children}</Text>
}

export function EmptyState({ icon: Icon, image, title, body, action }: { icon: LucideIcon; image?: ImageSourcePropType; title: string; body?: string; action?: ReactNode }) {
  const theme = useTheme()
  return (
    <View style={styles.empty}>
      {image ? <Image source={image} style={styles.emptyImage} /> : <View style={[styles.emptyIcon, { backgroundColor: theme.raised }]}><Icon size={28} color={theme.text} strokeWidth={1.8} /></View>}
      <Text style={[type.navTitle, { color: theme.text }, styles.center]}>{title}</Text>
      {body ? <Text style={[type.rowSub, { color: theme.textMuted }, styles.center]}>{body}</Text> : null}
      {action}
    </View>
  )
}

export type AvatarStatus = 'waiting' | 'running' | 'failed' | null

// An agent's mark on a soft disc, with a corner badge for what it is doing.
export function AgentAvatar({ agent, size = 40, status = null }: { agent: AgentKind; size?: number; status?: AvatarStatus }) {
  const theme = useTheme()
  const badge = status === 'waiting' ? theme.waiting : status === 'running' ? theme.running : status === 'failed' ? theme.danger : null
  return (
    <View style={{ width: size, height: size }}>
      <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.raised }]}>
        <AgentMark agent={agent} size={size * 0.5} color={theme.text} />
      </View>
      {badge ? <View style={[styles.badge, { backgroundColor: badge, borderColor: theme.surface }]} /> : null}
    </View>
  )
}

export function StatusPill({ label, tone }: { label: string; tone: 'waiting' | 'running' | 'success' | 'neutral' }) {
  const theme = useTheme()
  const color = tone === 'waiting' ? theme.waiting : tone === 'running' ? theme.running : tone === 'success' ? theme.success : theme.textMuted
  const background = tone === 'waiting' ? theme.waitingSoft : tone === 'running' ? theme.runningSoft : theme.raised
  return (
    <View style={[styles.pill, { backgroundColor: background }]}>
      <View style={[styles.pillDot, { backgroundColor: color }]} />
      <Text style={[type.micro, { color }]}>{label}</Text>
    </View>
  )
}

// iOS silently blocks the local network until it is allowed, so offer the one setting that fixes it.
export function NetworkPermissionHelp({ wide = false }: { wide?: boolean }) {
  const theme = useTheme()
  if (Platform.OS !== 'ios') return null
  return (
    <>
      <Text style={[type.caption, { color: theme.textMuted }]}>{t('networkPermissionHint')}</Text>
      <Button label={t('openSystemSettings')} onPress={() => void Linking.openSettings()} style={wide ? undefined : styles.bannerButton} wide={wide} />
    </>
  )
}

// Where the link to the computer stands, when it is not simply up.
export function LinkBanner({ inset = false }: { inset?: boolean }) {
  const theme = useTheme()
  const status = useSession((s) => s.status)
  const computer = useSession(computerOf)
  if (!computer || status === 'online' || status === 'idle') return null
  const connecting = status === 'connecting'
  const text = connecting ? t('connecting') : status === 'revoked' ? t('revoked') : status === 'disconnected' ? t('disconnected')
    : computer.lastOnlineAt ? t('offlineSince', { when: ago(computer.lastOnlineAt) }) : t('offline')
  return (
    <View style={[styles.banner, inset && styles.bannerInset, { backgroundColor: status === 'revoked' ? theme.dangerSoft : theme.surface }]} accessibilityLiveRegion="polite">
      <View style={styles.bannerHead}>
        {connecting ? <ActivityIndicator size="small" color={theme.textMuted} /> : <CloudOff size={18} color={status === 'revoked' ? theme.danger : theme.textMuted} />}
        <Text style={[type.secondary, styles.bannerTitle, { color: theme.text }]}>{text}</Text>
      </View>
      {status === 'offline' ? (
        <>
          <Text style={[type.caption, { color: theme.textMuted }]}>{t('offlineHint')}</Text>
          <NetworkPermissionHelp />
          <Button label={t('retry')} onPress={() => void connect(computer.key)} style={styles.bannerButton} />
        </>
      ) : status === 'disconnected' ? <Button label={t('reconnect')} onPress={() => void connect(computer.key)} style={styles.bannerButton} />
        : status === 'revoked' ? <Button label={t('rescan')} onPress={() => push({ name: 'pair' })} style={styles.bannerButton} /> : null}
    </View>
  )
}

// bottom: how far above the screen's bottom edge, clear of what floats there.
export function NoticeToast({ bottom }: { bottom: number }) {
  const theme = useTheme()
  const notice = useSession((s) => s.notice)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(dismissNotice, 4_000)
    return () => clearTimeout(timer)
  }, [notice])
  if (!notice) return null
  return (
    <Pressable onPress={dismissNotice} style={[styles.toast, { backgroundColor: theme.primary, bottom }]} accessibilityLiveRegion="assertive">
      <Text style={[type.rowSub, { color: theme.primaryText }]}>{notice}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fill: { flex: 1 },
  center: { textAlign: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.inset, gap: space.md, height: bars.nav },
  barTitle: { flex: 1, gap: 1 },
  barActions: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  largeHeading: { gap: space.xs, paddingBottom: space.xs },
  body: { paddingHorizontal: space.inset, paddingTop: space.sm, gap: space.lg },
  iconButton: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  chip: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, borderRadius: radius.pill, paddingHorizontal: 11 },
  chipFixed: { flexShrink: 0 },
  chipText: { flexShrink: 1, fontWeight: '500' },
  button: { minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  buttonWide: { alignSelf: 'stretch' },
  buttonText: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  card: { borderRadius: radius.group, padding: space.lg, gap: space.md },
  group: { gap: 6 },
  groupCard: { borderRadius: radius.group, overflow: 'hidden' },
  groupFooter: { paddingHorizontal: space.md },
  divider: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: ROW_PADDING, paddingVertical: space.sm + 2, minHeight: 52 },
  rowLeading: { width: ROW_LEADING, alignItems: 'center' },
  rowMain: { flex: 1, gap: 2 },
  sectionLabel: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md },
  empty: { alignItems: 'center', gap: space.md, paddingVertical: 48, paddingHorizontal: space.xxl },
  emptyImage: { width: 88, height: 88, borderRadius: 22, marginBottom: space.sm },
  emptyIcon: { width: 64, height: 64, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: -1, bottom: -1, width: 13, height: 13, borderRadius: radius.pill, borderWidth: 2.5 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, alignSelf: 'flex-start' },
  pillDot: { width: 6, height: 6, borderRadius: radius.pill },
  banner: { borderRadius: radius.group, padding: space.md, gap: space.sm },
  bannerInset: { marginHorizontal: space.inset, marginBottom: space.sm },
  bannerHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bannerTitle: { flex: 1, fontWeight: '600' },
  bannerButton: { alignSelf: 'flex-start', minHeight: 36 },
  toast: { position: 'absolute', left: space.inset, right: space.inset, paddingVertical: space.sm + 2, paddingHorizontal: space.lg, borderRadius: radius.pill, alignItems: 'center' }
})
