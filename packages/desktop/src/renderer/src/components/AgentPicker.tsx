import { t } from '../i18n'
import { quotaVerdict, agentDescriptor, type AgentKind } from '@antumi/protocol'
import { useCore } from '../core-store'
import { useInstalledAgents } from '../installed-agents'
import { agentDisplayLabel, agentLabel, shownConnector } from '../labels'
import { usePreferences } from '../preferences'
import { useNow } from '../usage-format'
import { quotaText, useRecommendation } from './AgentQuota'
import { ChatPicker, type PickerSize } from './ChatPicker'
import { AgentIcon } from './icons'

// A task's agent, as the app's other pickers choose one: each with its mark and how much of its
// quota is left. Locked while running (the session already started with this agent) and once
// abandoned. `labelled` sits it in a row of labelled buttons, as tall as they are.
export function AgentPicker({
  agent,
  locked,
  onChange,
  labelled = false,
  size = labelled ? 'large' : undefined
}: {
  agent: AgentKind | null
  locked: boolean
  onChange: (agent: AgentKind | null) => void
  labelled?: boolean
  size?: PickerSize
}) {
  const installed = useInstalledAgents()
  const environment = useCore((s) => s.environment)
  const settings = useCore((s) => s.chatSettings)
  const usage = useCore((s) => s.usage)
  const display = usePreferences((s) => s.usageDisplay)
  const now = useNow(60_000)
  // The task's own agent stays in the list when it is not here, so what the task says is visible.
  const kinds = agent && !installed.includes(agent) ? [...installed, agent] : installed
  const recommended = useRecommendation(installed)?.agent
  // A connector shows the manifest it runs as (chosen, or the only one installed).
  const connectorOf = (kind: AgentKind) => agentDescriptor(kind).dynamicBackends ? shownConnector(environment, settings) : null
  const chosenConnector = agent ? connectorOf(agent) : null
  return (
    <ChatPicker
      label="Agent"
      value={agent ?? ''}
      placeholder={t('AgentPicker.chooseAgent')}
      options={[
        ...kinds.map((kind) => {
          const connector = connectorOf(kind)
          return {
            value: kind,
            label: agentDisplayLabel(kind, connector),
            icon: <AgentIcon agent={kind} icon={connector?.icon} />,
            description: installed.includes(kind)
              ? [kind === recommended ? t('AgentPicker.recommended') : null, quotaText(quotaVerdict(usage?.[kind], now), display, now)].filter(Boolean).join(' · ') || null
              : t('AgentPicker.notInstalled')
          }
        }),
        ...(agent ? [{ value: '', label: t('AgentPicker.unspecified'), icon: <AgentIcon agent={null} /> }] : [])
      ]}
      size={size}
      placement="below"
      align="end"
      disabled={locked}
      title={locked ? t('AgentPicker.agentCannotChangeNow', { value1: agent ? agentDisplayLabel(agent, chosenConnector) : t('AgentPicker.notSelected') }) : undefined}
      onChange={(value) => onChange(kinds.find((kind) => kind === value) ?? null)}
    />
  )
}
