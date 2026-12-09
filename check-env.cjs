const core = JSON.parse(require('node:fs').readFileSync('C:/Users/Eason/.antumi-verify/core.json', 'utf8'))
const url = `ws://127.0.0.1:${core.port}/?token=${core.token}`
const ws = new WebSocket(url)
let id = 0
const pending = new Map()
function call(method, params) {
  return new Promise((resolve, reject) => {
    const reqId = ++id
    pending.set(reqId, { resolve, reject })
    ws.send(JSON.stringify({ jsonrpc: '2.0', id: reqId, method, params }))
  })
}
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data)
  const p = pending.get(msg.id)
  if (!p) return
  pending.delete(msg.id)
  if (msg.error) p.reject(new Error(JSON.stringify(msg.error)))
  else p.resolve(msg.result)
}
ws.onerror = (e) => { console.error('WS error', e.message || e); process.exit(1) }
ws.onopen = async () => {
  try {
    const env = await call('system.environment', { refresh: true })
    console.log('=== 环境检测结果 ===')
    for (const check of env.checks) {
      if (['doubao', 'raccoon', 'deepai'].includes(check.tool)) {
        console.log(`${check.tool}: status=${check.status} path=${check.path || 'null'} version=${check.version || 'null'}`)
      }
    }
    console.log('\n=== 所有 agent 检查 ===')
    console.log(env.checks.map(c => `${c.tool}:${c.status}`).join(', '))
    process.exit(0)
  } catch (e) {
    console.error('call failed:', e.message)
    process.exit(1)
  }
}
setTimeout(() => { console.error('timeout'); process.exit(1) }, 15000)