// 商汤小浣熊 box-agent 的 ACP 薄包装。
//
// 为什么要它：box-agent-acp.exe 是标准 ACP 服务端（initialize / session/new /
// session/prompt 都正常），但缺 Antumi 驱动要求的三样东西：
//   1. 没有 session/set_config_option / set_mode / set_model（回 -32601），
//      而 Antumi 启动时必发 set_config_option(permissionMode=…)
//   2. session/new 不返回 configOptions，驱动切模式时找不到配置项 → 启动失败
//   3. 没有模型目录 RPC，驱动的 modelsRead 永远 false → 永远不就绪
//
// 另外两件事：
//   * 模型是进程启动时从 config.yaml 读死的 → 新会话用 launch.preferred.model，
//     启动前写进 config.yaml；会话中途换模型回明确的错误
//   * 思考档位：运行时只会发 reasoning_effort:"none"（它要 App 的 llm_binding
//     profile 才认托管思考）。所以这里起一个本机小代理，把 api_base 指过去，
//     按 Antumi 选的档位改写请求体里的 reasoning_effort —— 网关本身认
//     none/minimal/low/medium/high/max。
import { spawn } from 'node:child_process';
import http from 'node:http';
import { appendFileSync, copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// 优先用复制出来的一份（卸载小浣熊也不受影响），没有再回落到安装目录
const RUNTIME_COPY = 'C:/Users/Eason/.antumi/raccoon-runtime/bin/box-agent-acp.exe';
const EXE = process.env.BOX_AGENT_EXE
  || (existsSync(RUNTIME_COPY)
    ? RUNTIME_COPY
    : 'D:/OtherSoftware/raccoonoffice-desktop/@raccoonoffice-desktop/resources/box-agent-runtime/bin/box-agent-acp.exe');
const HOME = process.env.BOX_AGENT_HOME || 'C:/Users/Eason/.antumi/raccoon-home';
const CONFIG = path.join(HOME, 'config');
const CONFIG_YAML = path.join(CONFIG, 'config.yaml');
const AUTH_FILE = path.join(CONFIG, 'auth.json');
const CATALOG_FILE = path.join(HOME, 'model-catalog.json');
const UPSTREAM_FILE = path.join(HOME, 'upstream.txt');
const API_BASE = 'https://xiaohuanxiong.com/api/web/llm/v2';

// 桌面端会定期刷新登录 token；启动前把它的 auth.json 同步一份过来，免得用旧 token 401。
// 只读桌面端目录，绝不写它。
const AUTH_SRC = process.env.BOX_AGENT_AUTH_SOURCE
  || 'C:/Users/Eason/.office-raccoon/agent/config/auth.json';
try {
  const src = statSync(AUTH_SRC);
  let stale = true;
  try { stale = statSync(AUTH_FILE).mtimeMs < src.mtimeMs; } catch {}
  if (stale) copyFileSync(AUTH_SRC, AUTH_FILE);
} catch {}

// 排查用：BOX_AGENT_WRAP_DEBUG=1 时把进出的帧和 stderr 落到 wrap.log（每次启动清空）。
// 默认关——日志里会有对话原文。
const LOG = process.env.BOX_AGENT_WRAP_LOG || path.join(HOME, 'wrap.log');
const DEBUG = process.env.BOX_AGENT_WRAP_DEBUG === '1';
if (DEBUG) { try { writeFileSync(LOG, ''); } catch {} }
const dbg = DEBUG ? (dir, text) => {
  try { appendFileSync(LOG, new Date().toISOString().slice(11, 23) + ' ' + dir + ' ' + String(text).slice(0, 2000) + '\n'); } catch {}
} : () => {};

let LAUNCH = {};
try { LAUNCH = JSON.parse(process.env.BOX_AGENT_LAUNCH || '{}'); } catch {}

// 小浣熊的模型目录（官方 /model_catalog；缓存一份，断网也能列）
let CATALOG = [];
try {
  const cached = JSON.parse(readFileSync(CATALOG_FILE, 'utf8'));
  if (Array.isArray(cached)) CATALOG = cached;
} catch {}
const normalizeModel = (m) => {
  const t = m.params?.raccoon_thinking;
  return {
    id: m.model_name || m.name,
    name: m.description || m.name,
    contextWindow: m.params?.context_window ?? null,
    multiplier: m.billing_effective_multiplier ?? null,
    visible: m.visible !== false,
    thinking: t ? {
      levels: (t.display_levels || []).map((l) => l.value),
      labels: Object.fromEntries((t.display_levels || []).map((l) => [l.value, l.label])),
      canDisable: !!t.can_disable,
      default: t.default_level || null
    } : null
  };
};
const refreshCatalog = async () => {
  try {
    const token = JSON.parse(readFileSync(AUTH_FILE, 'utf8')).access_token;
    if (!token) return;
    const res = await fetch(API_BASE + '/model_catalog', {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) return;
    const data = (await res.json()).data;
    const models = (data?.categories || []).flatMap((c) => c.models || []).map(normalizeModel).filter((m) => m.id);
    if (models.length) {
      CATALOG = models;
      try { writeFileSync(CATALOG_FILE, JSON.stringify(models, null, 1), 'utf8'); } catch {}
      dbg('catalog', models.length + ' models');
    }
  } catch (e) { dbg('catalog', '拉取失败: ' + (e.message || e)); }
};
await refreshCatalog();

// ── 模型/档位 ────────────────────────────────────────────────
const LEVEL_TO_EFFORT = { level_1: 'minimal', level_2: 'low', level_3: 'medium', level_4: 'high', level_5: 'max' };
const configModel = () => {
  try {
    const m = readFileSync(CONFIG_YAML, 'utf8').match(/^model:\s*"?([^"\n]+)"?/m);
    if (m) return m[1].trim();
  } catch {}
  return 'box-agent';
};
const WANT_MODEL = LAUNCH?.preferred?.model || null;
const DEFAULT_MODEL = (() => {
  try { return readFileSync(path.join(HOME, 'default-model'), 'utf8').trim(); } catch {}
  return process.env.BOX_AGENT_DEFAULT_MODEL || 'sn-sensenova-6-8-flash';
})();
const modelInfo = (id) => CATALOG.find((m) => m.id === id) || { id, name: id, thinking: null };
const thinkingOptionsFor = (info) => {
  const t = info.thinking;
  const levels = t?.levels?.length ? t.levels : ['level_1', 'level_2', 'level_3', 'level_4', 'level_5'];
  const opts = levels.map((v) => ({ value: LEVEL_TO_EFFORT[v] || v, name: t?.labels?.[v] || v }));
  if (t?.canDisable) opts.unshift({ value: 'off', name: 'Off' });
  return opts;
};
const defaultEffortFor = (info) => {
  const d = info.thinking?.default;
  if (!d) return 'off';
  return d === 'off' ? 'off' : (LEVEL_TO_EFFORT[d] || d);
};

let selectedModel = WANT_MODEL || DEFAULT_MODEL || configModel();
let effort = LAUNCH?.preferred?.effort || defaultEffortFor(modelInfo(selectedModel));

const writeConfig = (mutate) => {
  try {
    let y = readFileSync(CONFIG_YAML, 'utf8');
    const next = mutate(y);
    if (next && next !== y) writeFileSync(CONFIG_YAML, next, 'utf8');
  } catch {}
};
const writeConfigModel = (id) => {
  if (!id) return;
  const ctx = modelInfo(id).contextWindow;
  writeConfig((y) => {
    let s = y.replace(/^model:\s*.*$/m, 'model: "' + id + '"');
    if (ctx) s = s.replace(/^context_window:\s*\d+/m, 'context_window: ' + ctx);
    return s;
  });
};

// ── 本机改写代理：把 reasoning_effort 换成 Antumi 选的档位 ────────────
const readApiBase = () => {
  try {
    const m = readFileSync(CONFIG_YAML, 'utf8').match(/^api_base:\s*"([^"]+)"/m);
    if (m) return m[1].replace(/\/$/, '');
  } catch {}
  return API_BASE;
};
let upstream = API_BASE;
{
  const base = readApiBase();
  if (/^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(base)) {
    try { upstream = readFileSync(UPSTREAM_FILE, 'utf8').trim() || API_BASE; } catch {}
  } else {
    upstream = base;
    try { writeFileSync(UPSTREAM_FILE, upstream, 'utf8'); } catch {}
  }
}
const requestEffort = () => (effort === 'off' || !effort ? 'none' : effort);
const proxy = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', async () => {
    let body = Buffer.concat(chunks);
    if (req.method === 'POST' && body.length) {
      try {
        const j = JSON.parse(body.toString('utf8'));
        j.reasoning_effort = requestEffort();
        body = Buffer.from(JSON.stringify(j), 'utf8');
      } catch {}
    }
    try {
      const token = JSON.parse(readFileSync(AUTH_FILE, 'utf8')).access_token;
      const r = await fetch(upstream + req.url.replace(/^\/v1/, ''), {
        method: req.method,
        headers: {
          'content-type': req.headers['content-type'] || 'application/json',
          accept: req.headers.accept || 'text/event-stream',
          authorization: 'Bearer ' + token
        },
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
        signal: AbortSignal.timeout(600000)
      });
      res.writeHead(r.status, Object.fromEntries([...r.headers].filter(([k]) => !/content-encoding|transfer-encoding|content-length|connection/i.test(k))));
      const reader = r.body?.getReader();
      if (!reader) { res.end(await r.text()); return; }
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
    } catch (e) {
      dbg('proxy', '转发失败: ' + (e.message || e));
      try { res.writeHead(502); res.end(String(e)); } catch {}
    }
  });
});
await new Promise((resolve, reject) => {
  proxy.once('error', reject);
  proxy.listen(0, '127.0.0.1', resolve);
});
const proxyPort = proxy.address().port;
dbg('boot', 'cwd=' + process.cwd() + ' home=' + HOME + ' model=' + selectedModel + ' effort=' + effort + ' proxy=' + proxyPort + ' upstream=' + upstream);

writeConfigModel(selectedModel);
writeConfig((y) => y.replace(/^api_base:\s*.*$/m, 'api_base: "http://127.0.0.1:' + proxyPort + '/v1"'));

const modelsForUi = () => (CATALOG.length ? [...CATALOG].sort((a, b) => (b.visible === true) - (a.visible === true)) : [modelInfo(selectedModel)])
  .map((m) => ({
    value: m.id,
    name: m.name,
    ...(m.contextWindow ? { contextWindow: m.contextWindow } : {}),
    configOptions: thinkingOptionsFor(m).length
      ? [{ id: 'thinking', name: 'Thinking', category: 'thought_level', options: thinkingOptionsFor(m) }]
      : []
  }));

const child = spawn(EXE, [], {
  env: { ...process.env, BOX_AGENT_HOME: HOME },
  cwd: process.cwd(),
  stdio: ['pipe', 'pipe', 'pipe'],
  windowsHide: true
});

child.on('error', (e) => {
  process.stderr.write('[box-agent-wrap] 启动失败: ' + (e.message || e) + '\n');
  process.exit(1);
});

const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');

// 小浣熊会在正文末尾塞一段 ```action_hint {...}``` —— 那是它自家客户端的按钮协议，
// Antumi 不认，只会原样显示成一个代码块。这里在流式文本里把整段剥掉。
const ACTION_MARK = '```action_hint';
let fenceHold = '';
let inAction = false;
const resetFence = () => { fenceHold = ''; inAction = false; };
const stripActionHints = (text) => {
  fenceHold += text;
  let out = '';
  for (;;) {
    if (!inAction) {
      const at = fenceHold.indexOf(ACTION_MARK);
      if (at >= 0) { out += fenceHold.slice(0, at); fenceHold = fenceHold.slice(at + ACTION_MARK.length); inAction = true; continue; }
      let keep = 0;
      for (let k = Math.min(ACTION_MARK.length - 1, fenceHold.length); k > 0; k--) {
        if (ACTION_MARK.startsWith(fenceHold.slice(fenceHold.length - k))) { keep = k; break; }
      }
      out += fenceHold.slice(0, fenceHold.length - keep);
      fenceHold = fenceHold.slice(fenceHold.length - keep);
      break;
    }
    const end = fenceHold.indexOf('```');
    if (end >= 0) { fenceHold = fenceHold.slice(end + 3); inAction = false; continue; }
    let keep = 0;
    for (let k = Math.min(2, fenceHold.length); k > 0; k--) {
      if ('```'.startsWith(fenceHold.slice(fenceHold.length - k))) { keep = k; break; }
    }
    fenceHold = fenceHold.slice(fenceHold.length - keep);
    break;
  }
  return out;
};

// Antumi 写帧是 JSON + "\n"；按行切。
let buf = '';
process.stdin.on('data', (chunk) => {
  buf += chunk.toString('utf8');
  let at;
  while ((at = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, at);
    buf = buf.slice(at + 1);
    if (!line.trim()) continue;
    dbg('in ', line);
    let frame;
    try {
      frame = JSON.parse(line);
    } catch {
      child.stdin.write(line + '\n');
      continue;
    }
    const method = frame?.method;
    if (method === 'session/set_config_option' || method === 'session/set_mode' || method === 'session/set_model') {
      const configId = frame.params?.configId;
      const value = frame.params?.value ?? frame.params?.modelId;
      // 思考档位：真正生效的是本机代理改写 reasoning_effort
      if (configId === 'thinking' && value) {
        effort = String(value);
        dbg('effort', effort);
        if (frame.id !== undefined && frame.id !== null) reply(frame.id, {});
        continue;
      }
      // 模型：运行时启动时固定，只能换会话
      if ((configId === 'model' || method === 'session/set_model') && value && value !== selectedModel) {
        dbg('model', '中途换模型被拒: ' + value + '（当前 ' + selectedModel + '）');
        process.stdout.write(JSON.stringify({
          jsonrpc: '2.0', id: frame.id,
          error: { code: -32000, message: '小浣熊的模型在进程启动时固定：请新建会话使用 ' + value }
        }) + '\n');
        continue;
      }
      dbg('swallow', method + ' id=' + frame.id);
      if (frame.id !== undefined && frame.id !== null) reply(frame.id, {});
      continue;
    }
    // Antumi 只在收到这个 RPC 之后才认为模型目录读到了（modelsRead）
    if (method === 'antumi/list_models') {
      const list = modelsForUi();
      dbg('models', 'id=' + frame.id + ' 共 ' + list.length);
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: frame.id, result: { models: list } }) + '\n');
      continue;
    }
    if (method === 'session/prompt') resetFence();
    child.stdin.write(line + '\n');
  }
});
process.stdin.on('end', () => {
  try { child.stdin.end(); } catch {}
});

let outBuf = '';
child.stdout.on('data', (chunk) => {
  outBuf += chunk.toString('utf8');
  let at;
  while ((at = outBuf.indexOf('\n')) >= 0) {
    const line = outBuf.slice(0, at);
    outBuf = outBuf.slice(at + 1);
    if (!line.trim()) continue;
    dbg('out', line);
    let out = line;
    try {
      const f = JSON.parse(line);
      // box-agent 把内部记账帧也发成 tool_call：agent-activity-*（流阶段）、
      // llm-output-*（整段输出）、turn-usage-*（用量）。Antumi 会把它们画成
      // 三个「步骤」，所以这里直接丢掉（正文仍由 agent_message_chunk 提供）。
      if (f?.method === 'session/update') {
        const u = f.params?.update || {};
        const toolId = String(u.toolCallId || '');
        if (/^(agent-activity-|llm-output-|turn-usage-)/.test(toolId) && /^tool_call/.test(String(u.sessionUpdate || ''))) {
          dbg('drop', toolId);
          continue;
        }
        if (u.sessionUpdate === 'agent_message_chunk') {
          const raw = String(u.content?.text ?? '');
          if (raw) {
            const cleaned = stripActionHints(raw);
            if (!cleaned) { dbg('strip', 'action_hint 片段已丢弃'); continue; }
            if (cleaned !== raw) {
              f.params.update = { ...u, content: { ...(u.content || {}), text: cleaned } };
              out = JSON.stringify(f);
            }
          }
        }
      }
      // session/new 补 configOptions：驱动要求 permissionMode 配置项存在
      if (f && f.result && f.result.sessionId && !f.result.configOptions) {
        const opts = thinkingOptionsFor(modelInfo(selectedModel));
        f.result.configOptions = [
          {
            type: 'select', id: 'permissionMode', name: 'Permission Mode', category: 'mode',
            currentValue: 'default',
            options: [
              { value: 'default', name: 'Ask' },
              { value: 'auto', name: 'Auto' },
              { value: 'bypassPermissions', name: 'Bypass' }
            ]
          },
          {
            type: 'select', id: 'model', name: 'Model', category: 'model',
            currentValue: selectedModel,
            options: modelsForUi().map((m) => ({ value: m.value, name: m.name, ...(m.contextWindow ? { contextWindow: m.contextWindow } : {}) }))
          },
          ...opts.length
            ? [{ type: 'select', id: 'thinking', name: 'Thinking', category: 'thought_level', currentValue: effort, options: opts }]
            : []
        ];
        out = JSON.stringify(f);
        dbg('inject', 'configOptions for ' + f.result.sessionId + ', model=' + selectedModel + ', effort=' + effort);
      }
    } catch {}
    process.stdout.write(out + '\n');
  }
});
child.stderr.on('data', (chunk) => {
  dbg('err', chunk.toString('utf8'));
  process.stderr.write(chunk);
});
child.on('exit', (code, signal) => dbg('exit', 'child code=' + code + ' signal=' + signal));
process.on('exit', (code) => dbg('exit', 'wrapper code=' + code));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));

const stop = () => { try { child.kill(); } catch {} try { proxy.close(); } catch {} };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
process.on('exit', stop);
