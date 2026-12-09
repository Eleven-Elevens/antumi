import type { AgentDescriptor } from './agent-descriptor'

const install = '从商汤小浣熊桌面应用安装，或运行官方安装脚本'

export const raccoon: AgentDescriptor = {
  label: '小浣熊',
  cli: 'box-agent',
  setup: 'account',
  modes: {
    ask: { label: '询问', description: '按小浣熊的默认规则请求批准' },
    acceptEdits: { label: '自动接受编辑', description: '自动接受文件编辑，其他操作仍询问' },
    plan: { label: '规划', description: '只读探索并提交计划，你批准后才执行' },
    bypass: { label: '全部放行', description: '运行工具时跳过审批' }
  },
  startModes: ['ask', 'acceptEdits', 'plan'],
  defaultStartMode: 'ask',
  discussionMode: 'plan',
  readOnlyMode: 'plan',
  capabilities: {
    unattended: false,
    bypass: true,
    autoMode: false,
    pathMentions: false,
    optionsWhileBusy: false,
    skills: true,
    userMcp: true,
    modelProviders: [],
    accounts: false
  },
  environment: {
    role: '通过 box-agent-acp.exe 运行商汤小浣熊的 ACP 服务，模型由小浣熊官方提供。',
    install,
    verifyNativeModels: true,
    signIn: '在商汤小浣熊桌面应用中登录'
  },
  usageWhere: '在小浣熊中查看',
  translations: {
    en: {
      label: 'Raccoon',
      modes: {
        ask: { label: 'Ask', description: 'Use Raccoon\'s default tool approval rules' },
        acceptEdits: { label: 'Auto-accept edits', description: 'Accept file edits automatically, ask for other operations' },
        plan: { label: 'Plan', description: 'Explore read-only and submit a plan; execute after approval' },
        bypass: { label: 'Full access', description: 'Run tools without asking for approval' }
      },
      environment: {
        role: 'Runs SenseTime Raccoon\'s ACP service through box-agent-acp.exe; models provided by Raccoon.',
        install,
        verifyNativeModels: true,
        signIn: 'Sign in through the SenseTime Raccoon desktop app'
      },
      usageWhere: 'Check in Raccoon'
    }
  }
}