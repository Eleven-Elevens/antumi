import type { AgentDescriptor } from './agent-descriptor'

const install = '从商汤小浣熊桌面应用安装，或运行官方安装脚本'

export const raccoon: AgentDescriptor = {
  label: '小浣熊',
  cli: 'box-agent',
  setup: 'account',
  modes: {
    ask: { label: '无审批', description: '小浣熊的 box-agent 不支持交互审批，工具会直接执行；只在信任的项目里使用' }
  },
  startModes: ['ask'],
  defaultStartMode: 'ask',
  discussionMode: 'ask',
  readOnlyMode: 'ask',
  capabilities: {
    readOnly: false,
    unattended: false,
    bypass: false,
    autoMode: false,
    pathMentions: false,
    optionsWhileBusy: false,
    skills: false,
    userMcp: true,
    modelProviders: [],
    accounts: false
  },
  environment: {
    role: '通过 box-agent-acp.exe 运行商汤小浣熊的 ACP 服务，模型由小浣熊官方提供。box-agent 没有交互审批，工具会直接执行。',
    install,
    verifyNativeModels: true,
    signIn: '在商汤小浣熊桌面应用中登录'
  },
  usageWhere: '在小浣熊中查看',
  translations: {
    en: {
      label: 'Raccoon',
      modes: {
        ask: { label: 'No approval', description: 'Raccoon\'s box-agent has no interactive approvals; tools run directly. Use only in trusted projects' }
      },
      environment: {
        role: 'Runs SenseTime Raccoon\'s ACP service through box-agent-acp.exe; models provided by Raccoon. box-agent has no interactive approvals, so tools run directly.',
        install,
        verifyNativeModels: true,
        signIn: 'Sign in through the SenseTime Raccoon desktop app'
      },
      usageWhere: 'Check in Raccoon'
    }
  }
}