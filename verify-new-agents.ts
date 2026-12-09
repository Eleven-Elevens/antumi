/**
 * 验证三个新 Agent 是否正确集成
 * 运行: npx tsx verify-new-agents.ts
 */

import { AGENT_KINDS } from './packages/protocol/src/agent'
import { AGENT_DESCRIPTORS, agentDescriptor } from './packages/protocol/src/agents/index'
import { AGENT_ADAPTERS, adapterOf } from './packages/core/src/agents/index'

console.log('=== 验证三个新 Agent ===\n')

const newAgents = ['doubao', 'raccoon', 'deepai'] as const

// 1. 验证 AGENT_KINDS 包含新 agent
console.log('1. 检查 AGENT_KINDS:')
for (const kind of newAgents) {
  const exists = AGENT_KINDS.includes(kind)
  console.log(`   ${kind}: ${exists ? '✅' : '❌'}`)
  if (!exists) process.exit(1)
}

// 2. 验证 descriptor 存在且可访问
console.log('\n2. 检查 Agent Descriptors:')
for (const kind of newAgents) {
  const descriptor = agentDescriptor(kind)
  console.log(`   ${kind}:`)
  console.log(`     label: ${descriptor.label}`)
  console.log(`     cli: ${descriptor.cli}`)
  console.log(`     modes: ${Object.keys(descriptor.modes).join(', ')}`)
  console.log(`     ✅`)
}

// 3. 验证 adapter 存在且可访问
console.log('\n3. 检查 Agent Adapters:')
for (const kind of newAgents) {
  const adapter = adapterOf(kind)
  console.log(`   ${kind}:`)
  console.log(`     kind: ${adapter.kind}`)
  console.log(`     command: ${JSON.stringify(adapter.command())}`)
  console.log(`     permissionModes: ${adapter.permissionModes.join(', ')}`)
  console.log(`     ✅`)
}

// 4. 验证 AGENT_DESCRIPTORS 和 AGENT_ADAPTERS 包含所有 agent
console.log('\n4. 验证注册表完整性:')
const allKinds = Object.keys(AGENT_DESCRIPTORS)
const allAdapters = Object.keys(AGENT_ADAPTERS)
console.log(`   Descriptors: ${allKinds.length} 个 (期望 23 个)`)
console.log(`   Adapters: ${allAdapters.length} 个 (期望 23 个)`)

if (allKinds.length !== 23 || allAdapters.length !== 23) {
  console.log('   ❌ 数量不匹配')
  process.exit(1)
}

console.log('   ✅')

console.log('\n=== 所有验证通过！===')
console.log('\n三个新 Agent 已正确集成:')
console.log('  - 豆包工作 (doubao)')
console.log('  - 小浣熊 (raccoon)')
console.log('  - DeepAI Code (deepai)')