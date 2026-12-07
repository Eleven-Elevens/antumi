import { useEffect, useState, type ComponentProps, type ReactElement } from 'react'
import { ActivityIndicator, Alert, AppState, Linking, Switch, Text, useColorScheme } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import { BatteryCharging, Bell, Download, Fingerprint, Gauge, Info, Laptop, LogOut, MessageSquare, RefreshCw, Settings, Shield, Wifi, WifiOff } from 'lucide-react-native'
import { androidNotices, backgroundService, computerNotices } from '../android-connection'
import { apkUpdatesAvailable, openApkUpdate } from '../apk-update'
import { t } from '../i18n'
import { reset, useNavigation } from '../navigation'
import { computerOf, connect, disconnect, forget, pushTurnedOff, pushTurnedOn, setBackgroundConnection, setConversationAlerts, setLock, setOfflineAlerts, setOfflineRecovery, startBackgroundConnection, useSession } from '../session'
import { quotaNotices, openAppSettings, pushAvailable, startPush, usePush, type PushState } from '../push'
import type { Computer } from '../storage'
import { type, useTheme } from '../theme'
import { checkNow, currentVersion, updatesSupported, useUpdate } from '../updates'
import { updateFailure } from '../update-failure'
import { ListGroup, ListRow, Muted } from './ui'

// The phone's settings as groups, shared by the 我的 tab and the settings reached with no computer
// picked: notifications, security, the current computer and about.

// The track in the primary colour when on, the thumb as the mockup's: card off, on-primary on. In
// dark a card-coloured thumb vanishes into the card, so it is grey there.
function SettingSwitch(props: Omit<ComponentProps<typeof Switch>, 'trackColor' | 'thumbColor'>) {
  const theme = useTheme()
  const dark = useColorScheme() === 'dark'
  return <Switch {...props} trackColor={{ true: theme.primary, false: theme.sunken }} thumbColor={props.value ? theme.primaryText : dark ? theme.text3 : theme.surface} />
}

function pushText(state: PushState, refused: string | null): string {
  if (refused) return refused
  switch (state.kind) {
    case 'off': return t('pushOff')
    case 'pending': return t('pushPending')
    case 'on': return t('pushOn')
    case 'unsupported': return t('pushUnsupported')
    case 'failed': return state.reason === 'ACTION_REQUIRED' ? t('pushActionRequired') : t('pushFailed', { reason: state.reason })
  }
}

// Push through the phone's UnifiedPush app, for whichever computer is connected.
function usePushRows(): ReactElement[] {
  const state = usePush((s) => s.state)
  const [refused, setRefused] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!pushAvailable()) return []
  const turn = async (on: boolean) => {
    setBusy(true)
    setRefused(null)
    try {
      if (!on) return await pushTurnedOff()
      const why = await startPush()
      if (why === 'no-distributor') setRefused(t('pushNoDistributor'))
      else if (why === 'denied') setRefused(t('pushDenied'))
      else if (why === null) await pushTurnedOn()
    } finally {
      setBusy(false)
    }
  }
  const on = state.kind !== 'off'
  return [
    <ListRow key="push" icon={Bell} title={t('pushTitle')} subtitle={pushText(state, refused)} subtitleLines={4} chevron={false}
      trailing={<SettingSwitch accessibilityLabel={t('pushTitle')} value={on} disabled={busy} onValueChange={(value) => void turn(value)} />} />,
    ...(on ? [<ListRow key="push-background" icon={BatteryCharging} title={t('pushBackground')} subtitle={t('pushBackgroundHint')} subtitleLines={4} onPress={openAppSettings} />] : [])
  ]
}

// Whether the system lets a kind of notice through, asked again each time the app comes back. ask
// stays the same function across renders.
const askConversation = () => androidNotices.allowed()
const askQuota = () => quotaNotices.allowed()
const askOffline = () => computerNotices.allowed()

function useAllowed(available: boolean, ask: () => Promise<boolean>): [boolean | null, (value: boolean | null) => void] {
  const [allowed, setAllowed] = useState<boolean | null>(null)
  useEffect(() => {
    if (!available) return
    const check = () => void ask().then(setAllowed, () => setAllowed(false))
    check()
    const resumed = AppState.addEventListener('change', (state) => { if (state === 'active') check() })
    return () => resumed.remove()
  }, [available, ask])
  return [allowed, setAllowed]
}

// Every notice the phone gives and the connection that keeps them coming, as switches. computer:
// the one picked, whose offline alerts are its own; null with none picked.
export function NotificationGroup({ computer }: { computer: Computer | null }) {
  const settings = useSession((s) => s.settings)
  const background = useSession((s) => s.backgroundState)
  const current = useSession(computerOf)
  const pushState = usePush((s) => s.state)
  const [quota, setQuota] = useState(quotaNotices.enabled)
  const [noticesAllowed, setNoticesAllowed] = useAllowed(androidNotices.available, askConversation)
  const [quotaAllowed, setQuotaAllowed] = useAllowed(androidNotices.available && quotaNotices.available, askQuota)
  const [offlineAllowed, setOfflineAllowed] = useAllowed(computerNotices.available, askOffline)
  const pushRows = usePushRows()
  const backgroundText = background === 'running' ? t('backgroundRunning') : background === 'starting' ? t('backgroundStarting')
    : background === 'failed' ? t('backgroundFailed') : t('backgroundStopped')
  const toggleNotices = (enabled: boolean) => {
    void setConversationAlerts(enabled)
    if (enabled) void androidNotices.allowed(true).then(setNoticesAllowed, () => setNoticesAllowed(false))
  }
  const toggleQuota = (enabled: boolean) => {
    quotaNotices.set(enabled)
    setQuota(enabled)
    if (enabled) void quotaNotices.allowed(true).then(setQuotaAllowed, () => setQuotaAllowed(false))
    void pushTurnedOn().catch(() => Alert.alert(t('pushTitle'), t('settingsSaveFailed')))
  }
  const toggleOffline = (enabled: boolean) => {
    void setOfflineAlerts(enabled)
    if (enabled) void computerNotices.allowed(true).then(setOfflineAllowed, () => setOfflineAllowed(false))
  }
  const blocked = (settings.conversationAlerts && noticesAllowed === false) || (quota && quotaAllowed === false) || Boolean(computer?.offlineAlerts && offlineAllowed === false)
  const rows: ReactElement[] = [...pushRows]
  if (backgroundService.available) {
    rows.push(<ListRow key="background" icon={Wifi} title={t('backgroundConnection')} subtitle={settings.backgroundConnection ? backgroundText : null} chevron={false}
      trailing={<SettingSwitch accessibilityLabel={t('backgroundConnection')} value={settings.backgroundConnection} onValueChange={(enabled) => void setBackgroundConnection(enabled)} />} />)
    if (settings.backgroundConnection && current && !current.paused && (background === 'stopped' || background === 'failed')) {
      rows.push(<ListRow key="start-background" icon={RefreshCw} title={t('startBackground')} onPress={startBackgroundConnection} chevron={false} />)
    }
  }
  if (androidNotices.available) {
    rows.push(<ListRow key="alerts" icon={MessageSquare} title={t('conversationAlerts')}
      subtitle={!settings.conversationAlerts ? null : noticesAllowed === false ? t('noticesBlocked') : pushState.kind === 'on' && pushState.computerKey === current?.key ? t('alertsByPush') : null} chevron={false}
      trailing={<SettingSwitch accessibilityLabel={t('conversationAlerts')} value={settings.conversationAlerts} onValueChange={toggleNotices} />} />)
    if (quotaNotices.available) {
      rows.push(<ListRow key="quota" icon={Gauge} title={t('quotaAlerts')} subtitle={quota && quotaAllowed === false ? t('noticesBlocked') : null} chevron={false}
        trailing={<SettingSwitch accessibilityLabel={t('quotaAlerts')} value={quota} onValueChange={toggleQuota} />} />)
    }
  }
  if (computerNotices.available && computer) {
    rows.push(<ListRow key="offline" icon={WifiOff} title={t('offlineAlerts')} subtitle={computer.offlineAlerts ? t(offlineAllowed === false ? 'offlineNoticesBlocked' : 'offlineAlertsLocal') : null}
      subtitleLines={3} chevron={false}
      trailing={<SettingSwitch accessibilityLabel={t('offlineAlerts')} value={Boolean(computer.offlineAlerts)} onValueChange={toggleOffline} />} />)
    if (computer.offlineAlerts) {
      rows.push(<ListRow key="recovery" icon={Wifi} title={t('offlineRecoveryAlerts')} chevron={false}
        trailing={<SettingSwitch accessibilityLabel={t('offlineRecoveryAlerts')} value={Boolean(computer.offlineRecovery)} onValueChange={(enabled) => void setOfflineRecovery(enabled)} />} />)
    }
  }
  if (blocked) rows.push(<ListRow key="system" icon={Settings} title={t('systemNotificationSettings')} onPress={() => void Linking.openSettings()} />)
  return rows.length > 0 ? <ListGroup title={t('notifications')}>{rows}</ListGroup> : null
}

export function SecurityGroup() {
  const settings = useSession((s) => s.settings)
  const [lockable, setLockable] = useState<boolean | null>(null)
  useEffect(() => {
    void Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.getEnrolledLevelAsync()])
      .then(([hardware, level]) => setLockable(hardware && level !== LocalAuthentication.SecurityLevel.NONE))
  }, [])
  return (
    <ListGroup title={t('security')} footer={lockable === null ? undefined : t(lockable ? 'lockAfterBackground' : 'lockUnavailable')}>
      <ListRow icon={Fingerprint} title={t('lockOnOpen')} chevron={false}
        trailing={<SettingSwitch accessibilityLabel={t('lockOnOpen')} value={settings.lock} disabled={!lockable} onValueChange={(lock) => void setLock(lock)} />} />
    </ListGroup>
  )
}

// The computer picked: its name and addresses, what it lets this phone do, the link, and forgetting it.
export function ThisComputerGroup({ computer }: { computer: Computer }) {
  const theme = useTheme()
  const status = useSession((s) => s.status)
  const unpair = () => {
    Alert.alert(t('forget'), t('forgetConfirm', { name: computer.name }), [
      { text: t('back'), style: 'cancel' },
      { text: t('forget'), style: 'destructive', onPress: () => {
        const route = useNavigation.getState().stack.at(-1)
        void forget(computer.key).then(() => {
          if (!useSession.getState().current && useNavigation.getState().stack.at(-1) === route) reset({ name: 'computers' })
        })
      } }
    ])
  }
  return (
    <ListGroup title={t('thisComputer')}>
      <ListRow icon={Laptop} title={computer.name} subtitle={computer.hosts.join(' · ')} chevron={false} />
      <ListRow icon={Shield} title={t('access')} chevron={false}
        trailing={<Text style={[type.rowSub, { color: theme.textMuted }]}>{computer.access === 'operate' ? t('accessOperate') : t('accessView')}</Text>} />
      {status === 'revoked' ? null : status === 'disconnected' ? (
        <ListRow key="reconnect" icon={Wifi} title={t('reconnect')} onPress={() => void connect(computer.key)} chevron={false} />
      ) : (
        <ListRow key="disconnect" icon={WifiOff} title={t('disconnect')} onPress={() => void disconnect()} chevron={false} />
      )}
      <ListRow icon={LogOut} iconTone="danger" titleTone="danger" title={t('forget')} chevron={false} onPress={unpair} />
    </ListGroup>
  )
}

// The app's version and its updates, then the line about where the phone connects.
export function AboutGroup() {
  const theme = useTheme()
  const [checked, setChecked] = useState<null | 'checking' | 'none' | { failure: string }>(null)
  // One the daily check found shows here before anything is checked by hand.
  const found = useUpdate((s) => s.found)
  const check = async () => {
    setChecked('checking')
    try {
      setChecked(await checkNow() ? null : 'none')
    } catch (error) {
      setChecked({ failure: updateFailure(error, 'updateFailed') })
    }
  }
  const updateText = checked === 'checking' ? null : checked && typeof checked === 'object' ? checked.failure
    : found ? t('updateAvailable', { version: found.version }) : checked === 'none' ? t('upToDate') : null
  return (
    <>
      <ListGroup title={t('about')}>
        <ListRow icon={Info} title={t('appName')} chevron={false} trailing={<Text style={[type.rowSub, { color: theme.textMuted }]}>{currentVersion()}</Text>} />
        {updatesSupported ? (
          <ListRow key="check" icon={RefreshCw} title={t('checkUpdate')} subtitle={updateText} subtitleLines={3} chevron={false}
            trailing={checked === 'checking' ? <ActivityIndicator color={theme.textMuted} /> : null} onPress={checked === 'checking' ? undefined : () => void check()} />
        ) : null}
        {updatesSupported && found ? (
          <ListRow key="update" icon={Download} iconTone="accent" title={t(apkUpdatesAvailable ? 'updateNow' : 'download')} subtitle={found.version} onPress={() => openApkUpdate(found)} />
        ) : null}
      </ListGroup>
      <Muted center>{t('settingsFooter')}</Muted>
    </>
  )
}
