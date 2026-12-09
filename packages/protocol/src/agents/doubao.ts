import type { AgentDescriptor } from './agent-descriptor'

const install = 'npm install -g @bytedance/doubao-cli'

export const doubao: AgentDescriptor = {
  label: '豆包工作',
  cli: 'doubao',
  setup: 'account',
  modes: {
    ask: { label: '询问', description: '按豆包的默认规则请求批准' },
    auto: { label: '自动', description: '由豆包自动判断工具请求' },
    bypass: { label: '全部放行', description: '运行工具时跳过审批' }
  },
  startModes: ['ask', 'auto'],
  defaultStartMode: 'ask',
  discussionMode: 'ask',
  readOnlyMode: 'ask',
  capabilities: {
    unattended: false,
    bypass: true,
    autoMode: true,
    pathMentions: false,
    optionsWhileBusy: false,
    skills: false,
    userMcp: true,
    modelProviders: [],
    accounts: false
  },
  environment: {
    role: '通过 doubao acp serve 运行豆包工作 CLI，模型由 Magpie 网关提供。',
    install,
    verifyNativeModels: true,
    signIn: '在终端运行 doubao login，或在豆包工作桌面应用中登录'
  },
  usageWhere: '在豆包工作中查看',
  translations: {
    en: {
      label: 'Doubao Work',
      modes: {
        ask: { label: 'Ask', description: 'Use Doubao\'s default tool approval rules' },
        auto: { label: 'Auto', description: 'Let Doubao decide which tool calls need approval' },
        bypass: { label: 'Full access', description: 'Run tools without asking for approval' }
      },
      environment: {
        role: 'Runs the Doubao Work CLI through doubao acp serve; models provided by Magpie gateway.',
        install,
        verifyNativeModels: true,
        signIn: 'Run doubao login or sign in through the Doubao Work desktop app'
      },
      usageWhere: 'Check in Doubao Work'
    }
  }
}