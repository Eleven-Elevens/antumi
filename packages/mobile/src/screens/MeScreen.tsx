import { StyleSheet, View } from 'react-native'
import { ComputerList, openPairedComputer } from '../components/computers'
import { QuotaCards, useNow } from '../components/quota'
import { TabScreen, useTabShown } from '../components/tab-screen'
import { SectionLabel } from '../components/ui'
import { t } from '../i18n'
import { push } from '../navigation'
import { quotaProviders } from '../quota-text'
import { computerOf, useSession } from '../session'
import { SettingsGroups } from './SettingsScreen'

// The 我的 tab: the paired computers, the current one's usage limits, then every setting.
export function MeScreen() {
  const usage = useSession((s) => s.usage)
  const computer = useSession(computerOf)
  const several = useSession((s) => s.computers.length > 1)
  const providers = quotaProviders(useSession((s) => s.providers))
  // Resets count down only while the tab is seen.
  const now = useNow(60_000, useTabShown('me'))
  const read = providers.length > 0 || usage?.some((each) => each.status !== 'signed-out' && each.windows.length > 0)
  return (
    <TabScreen title={t('tabMe')}>
      <ComputerList title={t('computers')} onPick={openPairedComputer} onPair={() => push({ name: 'pair' })} />
      {computer && read ? (
        <View style={styles.quota}>
          <SectionLabel title={several ? t('quotaOn', { name: computer.name }) : t('quota')} />
          <QuotaCards usage={usage} now={now} providers={providers} />
        </View>
      ) : null}
      <SettingsGroups app={false} />
    </TabScreen>
  )
}

const styles = StyleSheet.create({
  quota: { gap: 6 }
})
