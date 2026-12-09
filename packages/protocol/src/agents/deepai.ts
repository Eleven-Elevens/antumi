import type { AgentDescriptor } from './agent-descriptor'

const install = '从 deepai.org 下载 DeepAI Code 客户端'

export const deepai: AgentDescriptor = {
  label: 'DeepAI Code',
  cli: 'deepai',
  setup: 'account',
  modes: {
    ask: { label: '询问', description: '按 DeepAI 的默认规则请求批准' },
    auto: { label: '自动', description: '由 DeepAI 自动判断工具请求' },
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
    role: '通过 DeepAI Code 客户端的本地编排服务运行，模型由 DeepAI 提供。',
    install,
    verifyNativeModels: true,
    signIn: '在 DeepAI Code 客户端中登录'
  },
  usageWhere: '在 DeepAI Code 中查看',
  translations: {
    en: {
      label: 'DeepAI Code',
      modes: {
        ask: { label: 'Ask', description: 'Use DeepAI\'s default tool approval rules' },
        auto: { label: 'Auto', description: 'Let DeepAI decide which tool calls need approval' },
        bypass: { label: 'Full access', description: 'Run tools without asking for approval' }
      },
      environment: {
        role: 'Runs through DeepAI Code client\'s local orchestration service; models provided by DeepAI.',
        install,
        verifyNativeModels: true,
        signIn: 'Sign in through the DeepAI Code client'
      },
      usageWhere: 'Check in DeepAI Code'
    }
  }
}