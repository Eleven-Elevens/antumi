/**
 * DeepAI Code ↔ ACP 桥
 *
 * 上游：DeepAI Code 客户端的本地编排 WebSocket（Effect RPC）
 * 下游：Antumi 以 ACP（stdio JSON-RPC）驱动本进程
 *
 * 帧格式差异（务必注意）：
 *   - Antumi → 本进程：`JSON.stringify(frame) + " "`（空格分隔，无换行）
 *   - 本进程 → Antumi：`JSON.stringify(frame) + "\n"`（按行切分）
 *
 * 只在 stdout 输出 JSON 帧；日志一律走 stderr。
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import net from 'node:net';
import { randomBytes, randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const DEEPAI_HOME = process.env.DEEPAI_CODE_HOME || path.join(HOME, '.deepai-code');
const DEEPAI_CLI = process.env.DEEPAI_CLI || path.join(DEEPAI_HOME, 'bin', 'deepai.cmd');
const RUNTIME = path.join(DEEPAI_HOME, 'userdata', 'server-runtime.json');
const POLL_MS = Number(process.env.DEEPAI_POLL_MS || 250);
const DEFAULT_MODEL = process.env.DEEPAI_MODEL || 'deepai/glm-5.3-flash';
const DEFAULT_INSTANCE = process.env.DEEPAI_INSTANCE || 'deepai';
const LOG_FILE = process.env.DEEPAI_BRIDGE_LOG || path.join(path.dirname(DEEPAI_HOME), '.antumi', 'bridges', 'bridge.log');
const log = (...a) => {
  const line = new Date().toISOString() + ' [deepai-bridge] ' + a.join(' ') + '\n';
  process.stderr.write(line);
  try { appendFileSync(LOG_FILE, line); } catch { /* 日志写不进去就算了 */ }
};

/* ───────────────── stdin：花括号配平切帧 ───────────────── */
const inBuf = { text: '', scanned: 0 };
function extractFrames() {
  const out = [];
  let i = inBuf.text.indexOf('{');
  while (i >= 0) {
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let j = i; j < inBuf.text.length; j++) {
      const c = inBuf.text[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { end = j; break; } }
    }
    if (end < 0) break;
    out.push(inBuf.text.slice(i, end + 1));
    inBuf.text = inBuf.text.slice(end + 1);
    i = inBuf.text.indexOf('{');
  }
  return out;
}
const send = (frame) => process.stdout.write(JSON.stringify(frame) + '\n');
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const notify = (method, params) => send({ jsonrpc: '2.0', method, params });
const replyErr = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

/* ───────────────── DeepAI 编排 WS 客户端 ───────────────── */
class Orchestration {
  constructor() { this.token = null; this.sock = null; this.seq = 0; this.pending = new Map(); this.buf = Buffer.alloc(0); this.ready = null; }

  mintToken() {
    const cache = path.join(DEEPAI_HOME, '.antumi-bridge-token.json');
    try {
      const c = JSON.parse(readFileSync(cache, 'utf8'));
      if (c.token && c.exp && c.exp - Date.now() > 5 * 60000) return c.token;
    } catch { /* 没有缓存就签新的 */ }
    const ttl = process.env.DEEPAI_TOKEN_TTL || '8h';
    const r = spawnSync('cmd.exe', ['/c', DEEPAI_CLI, 'auth', 'session', 'issue', '--token-only', '--ttl', ttl,
      '--scope', 'orchestration:read', '--scope', 'orchestration:operate', '--label', 'antumi-bridge'],
      { encoding: 'utf8', windowsHide: true });
    const tok = (r.stdout || '').trim().split(/\r?\n/).pop();
    if (!tok || tok.length < 40) throw new Error('签发 token 失败: ' + String(r.stderr || r.stdout || '').slice(0, 200));
    const hours = /^(\d+)h$/.exec(ttl)?.[1];
    const exp = Date.now() + (hours ? Number(hours) * 3600000 : 3600000) - 60000;
    try { writeFileSync(cache, JSON.stringify({ token: tok, exp })); } catch { /* 缓存失败不影响使用 */ }
    return tok;
  }

  async connect() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      if (!existsSync(RUNTIME)) throw new Error('找不到 ' + RUNTIME + '（DeepAI Code 客户端没装或从未启动过）');
      let lastErr = null;
      const tries = Number(process.env.DEEPAI_AUTOSTART_TRIES || 90);
      const deadline = Date.now() + Number(process.env.DEEPAI_WAIT_MS || 90000);
      for (let attempt = 0; attempt <= tries; attempt++) {
        const rt = JSON.parse(readFileSync(RUNTIME, 'utf8'));
        const host = rt.host || '127.0.0.1';
        const port = rt.port;
        this.token = process.env.DEEPAI_TOKEN || this.mintToken();
        try {
          await new Promise((res, rej) => {
            const key = randomBytes(16).toString('base64');
            this.sock = net.connect(port, host, () => {
              this.sock.write(`GET /ws?orchestrationProtocol=2&clientSurface=web HTTP/1.1\r\nHost: ${host}:${port}\r\n` +
                `Authorization: Bearer ${this.token}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
                `Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${key}\r\n\r\n`);
            });
            let hs = false, hbuf = Buffer.alloc(0);
            const onData = (d) => {
              if (!hs) {
                hbuf = Buffer.concat([hbuf, d]);
                const i = hbuf.indexOf('\r\n\r\n');
                if (i < 0) return;
                const head = hbuf.slice(0, i).toString();
                if (!/ 101 /.test(head)) return rej(new Error('WS 握手被拒: ' + head.split('\r\n')[0]));
                this.sock.setTimeout(0);   // 握手成功后取消空闲超时，否则静默 6s 会被砍
                this.sock.removeListener('data', onData);
                this.sock.on('data', (x) => this.onData(x));
                this.sock.on('close', () => { if (this.ready) log('WS 断开，下次重连'); this.ready = null; });
                hs = true; res();
                return;
              }
            };
            this.sock.on('data', onData);
            this.sock.on('error', (e) => { try { this.sock.destroy(); } catch {} rej(e); });
            // 端口已监听但还没就绪时会一直挂着，必须给每次尝试设上限
            this.sock.setTimeout(6000, () => { try { this.sock.destroy(); } catch {} rej(new Error('握手超时')); });
          });
          log('WS 已连接 ' + host + ':' + port);
          return;
        } catch (e) {
          lastErr = e;
          if (Date.now() > deadline) throw new Error("等 DeepAI Code 服务超时（" + Math.round(Number(process.env.DEEPAI_WAIT_MS || 90000) / 1000) + "s）：" + String(e?.message || e));
          const msg = String(e?.message || e);
          if (/ECONNREFUSED|ECONNRESET|EPIPE|socket hang up|握手超时/i.test(msg)) {
            if (attempt === 0) ensureClientRunning();
            else if (attempt === 40) ensureClientRunning(true);
            if (attempt === 0 || attempt % 10 === 0) log('等客户端起来… (' + msg + ')');
          } else if (/ 401 |握手被拒/.test(msg)) {
            // 客户端重启后旧 token 可能失效：丢掉缓存重签
            try { writeFileSync(CACHE_TOKEN, '{}'); } catch { /* ignore */ }
            log('token 可能失效，重签');
          } else if (attempt >= 3) {
            throw e;
          }
          await new Promise((r) => setTimeout(r, 750));
        }
      }
      throw new Error('连不上 DeepAI Code 客户端（127.0.0.1 上的编排端口拒绝连接）。请先打开 DeepAI Code 再发消息。' + (lastErr ? '（' + lastErr.message + '）' : ''));
    })().catch((e) => { this.ready = null; throw e; });
    return this.ready;
  }

  onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 2) {
      const op = this.buf[0] & 0x0f;
      let len = this.buf[1] & 0x7f, off = 2;
      if (len === 126) { len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (this.buf.length < off + len) return;
      const txt = this.buf.slice(off, off + len).toString('utf8');
      this.buf = this.buf.slice(off + len);
      if (op === 8) { log('WS 关闭'); this.ready = null; return; }
      let f; try { f = JSON.parse(txt); } catch { continue; }
      if (f._tag === 'Chunk') {
        const p = this.pending.get(f.requestId);
        if (p?.onChunk) for (const v of f.values || []) p.onChunk(v);
        continue;
      }
      if ((f._tag === 'Exit' || f._tag === 'Defect') && this.pending.has(f.requestId)) {
        const p = this.pending.get(f.requestId); this.pending.delete(f.requestId);
        if (f._tag === 'Exit') p.resolve(f.exit); else p.reject(new Error(String(f.defect).slice(0, 300)));
      }
    }
  }

  frame(obj) {
    const data = Buffer.from(JSON.stringify(obj), 'utf8');
    const mask = randomBytes(4);
    let h;
    if (data.length < 126) h = Buffer.from([0x81, 0x80 | data.length]);
    else if (data.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 0x80 | 126; h.writeUInt16BE(data.length, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 0x80 | 127; h.writeBigUInt64BE(BigInt(data.length), 2); }
    const m = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i++) m[i] = data[i] ^ mask[i % 4];
    return Buffer.concat([h, mask, m]);
  }

  async call(tag, payload, onChunk) {
    await this.connect();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onChunk });
      this.sock.write(this.frame({ _tag: 'Request', id, tag, payload, headers: [] }));
      setTimeout(() => { if (this.pending.delete(id)) reject(new Error('RPC 超时: ' + tag)); }, 120000);
    });
  }

  async ok(tag, payload) {
    const ex = await this.call(tag, payload);
    if (ex?._tag !== 'Success') throw new Error(tag + ' 失败: ' + JSON.stringify(ex).slice(0, 400));
    return ex.value;
  }
}

const oc = new Orchestration();

// ACP 审批请求 id → DeepAI 的 runtime request；Antumi 回答后翻成 runtime-request.respond。
const pendingApprovals = new Map();
let acpSeq = 1000;

/* ───────────────── 工程：cwd → projectId ───────────────── */
const projectCache = new Map();
async function projectFor(cwd) {
  const want = path.resolve(cwd).toLowerCase();
  if (projectCache.has(want)) return projectCache.get(want);
  // subscribeShell 是流式：取首个 snapshot 后就不再等待
  const snap = await new Promise(async (resolve, reject) => {
    let done = false;
    try {
      await oc.call('orchestration.subscribeShell', {}, (v) => {
        if (!done && v && v.kind === 'snapshot') { done = true; resolve(v.snapshot); }
      });
    } catch (e) { reject(e); }
    setTimeout(() => { if (!done) reject(new Error('拿不到 shell 快照')); }, 15000);
  });
  for (const p of snap.projects || []) {
    if (String(p.workspaceRoot || '').toLowerCase() === want) { projectCache.set(want, p.id); return p.id; }
  }
  const id = randomUUID();
  await oc.ok('projects.mutate', {
    type: 'project.create', commandId: randomUUID(), projectId: id,
    title: path.basename(cwd) || cwd,
    workspaceRoot: path.resolve(cwd),
    createWorkspaceRootIfMissing: false
  });
  log('已建工程 ' + id + ' → ' + cwd);
  projectCache.set(want, id);
  return id;
}

/* ───────────────── ACP 会话 ───────────────── */
// Antumi 每个 stage 会新起一个桥进程，用一个小文件把 ACP 会话 → DeepAI 线程接上，
// 否则第二条消息就换了个新线程、上下文全丢。
const STORE = path.join(path.dirname(DEEPAI_HOME), '.antumi', 'bridges', 'sessions.json');
function loadStore() {
  try { return JSON.parse(readFileSync(STORE, 'utf8')); } catch { return {}; }
}
function saveStore(all) {
  try { writeFileSync(STORE, JSON.stringify(all)); } catch { /* 存不下就算了 */ }
}
const store = loadStore();

const sessions = new Map(); // acpSessionId -> {cwd, threadId, projectId, mode, model, cancelled}
const MODE_TO_RUNTIME = {
  default: 'approval-required', auto: 'auto', bypassPermissions: 'full-access', ask: 'approval-required'
};

function promptText(prompt) {
  if (typeof prompt === 'string') return prompt;
  return (prompt || []).map((b) => (b && b.type === 'text' ? b.text || '' : b.type === 'image' ? '[图片]' : '')).filter(Boolean).join('\n');
}

const assistantText = (proj) =>
  (proj.messages || []).filter((m) => m.role === 'assistant').map((m) => m.text || '').join('\n\n');

// DeepAI 的模型目录（含每个模型的 thinking 档位），供 Antumi 的模型选择器使用。
// Antumi 的 readModels 要 { value, name, configOptions:[{ id, name, category:"thought_level", options:[{value,name}] }] }
const CACHE_TOKEN = path.join(DEEPAI_HOME, '.antumi-bridge-token.json');
const CLIENT_EXE = process.env.DEEPAI_CLIENT_EXE || 'C:/Users/Eason/AppData/Local/Programs/deepai-code-desktop/DeepAI Code.exe';
// 客户端没开时自动拉起它（DEEPAI_AUTOSTART=0 可关）
const SERVE_HEADLESS = process.env.DEEPAI_SERVE_CMD || 'C:/Users/Eason/.deepai-code/bin/serve-headless.cmd';
let guiTried = false;
// 优先起 headless（无窗口、单进程）；forceGui 时回退到 GUI 客户端
function ensureClientRunning(forceGui) {
  if (process.env.DEEPAI_AUTOSTART === '0') return;
  try {
    if (!forceGui && existsSync(SERVE_HEADLESS)) {
      spawn('cmd.exe', ['/c', SERVE_HEADLESS], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      log('已启动 headless server（无窗口）');
      return;
    }
    if (existsSync(CLIENT_EXE)) {
      guiTried = true;
      spawn(CLIENT_EXE, [], { detached: true, stdio: 'ignore' }).unref();
      log('已尝试启动 DeepAI Code 客户端（GUI 回退）');
    } else log('找不到客户端可执行文件: ' + CLIENT_EXE);
  } catch (e) { log('启动客户端失败: ' + (e.message || e)); }
}
let cachedModels = [];
// 客户端目录里这些模型的档位最高只到 high；xhigh / max 实测能透传（thinking:"max" 的轮次正常完成），
// 所以补在末尾，让选择器和 Claude Code 一样能看到 很高 / 最高。
const EXTRA_LEVELS = [{ value: 'xhigh', name: 'Extra High' }, { value: 'max', name: 'Max' }];
const extendLevels = (list) => {
  const have = new Set(list.map((o) => o.value));
  return [...list, ...EXTRA_LEVELS.filter((x) => !have.has(x.value))];
};
// 每次请求消耗的积分（客户端目录里的 theosPerRequest）。Antumi 把 AcpOptionValue.costRate
// 原样拼在模型名右侧（modelMeta），所以这里只给数字本身：0 / 2 / 40，不加单位。
const creditRate = (m) => {
  const v = m.theosPerRequest;
  return v == null || v === '' ? '0' : String(v);
};
// 模型 id：pi 实例给的是 "deepai/xxx"，但有的实例（如 DeepSeek Harness）把 slug 存成
// JSON 数组字符串 '["deepai","deepseek-v4.1-flash"]'，两种都要能认。
const modelIdOf = (m) => {
  const raw = String(m?.slug || '');
  if (!raw.startsWith('[')) return raw;
  try {
    const parts = JSON.parse(raw);
    return Array.isArray(parts) ? parts.join('/') : raw;
  } catch { return raw; }
};
async function listModels() {
  const cfg = await oc.ok('server.getConfig', {});
  const providers = cfg.providers || [];
  const inst = providers.find((p) => (p.models || []).length > 0 && p.instanceId === DEFAULT_INSTANCE)
    || providers.find((p) => (p.models || []).length > 0);
  if (!inst) return [];
  // 免费的那几个模型有时只挂在别的实例下（deepseek-v4.1-flash 就只在 DeepSeek Harness 里，
  // pi 目录只给收费的 -fast），而 pi 实例本身照样能跑 —— 只要是 deepai/ 的 id 就并进来。
  const seen = new Set();
  const rows = [];
  for (const m of [...(inst.models || []), ...providers.flatMap((p) => p.models || [])]) {
    const id = modelIdOf(m);
    if (!id.startsWith('deepai/') || seen.has(id)) continue;
    seen.add(id);
    rows.push({ ...m, slug: id });
  }
  // 免费模型排前面，其余按积分升序（同价保持客户端原顺序），免得最贵的排在前面、
  // 免费的反而被挤到列表末尾找不到。注意要按「原始条目」的积分排：
  // 映射之后的 name 里才有数字，对象本身已经没有 costRate 字段了。
  const rank = (s) => { const n = parseFloat(s); return Number.isFinite(n) ? n : 999; };
  rows.sort((a, b) => rank(creditRate(a)) - rank(creditRate(b)));
  return rows.map((m) => {
    const desc = (m.capabilities?.optionDescriptors || []).find((d) => d.type === 'select' && (d.options || []).length);
    return {
      value: m.slug,
      // 积分直接跟在名字后面：选择器右侧的 suffix 在窄窗口/裁切时容易被吃掉
      name: `${m.name || m.slug} · ${creditRate(m)}`,
      configOptions: desc
        ? [{
            // 统一叫 thinking：桥只会发 {id:"thinking"}，而别的实例的 descriptor 可能叫 reasoning_effort
            id: 'thinking',
            name: desc.label || desc.id,
            category: 'thought_level',
            options: extendLevels((desc.options || []).map((o) => ({ value: o.id, name: o.label || o.id, ...(o.isDefault ? { isDefault: true } : {}) })))
          }]
        : []
    };
  });
}

// 把当前会话选定的模型/档位翻成 DeepAI 的 ModelSelection
function modelSelectionFor(s) {
  const sel = { instanceId: s.instance || DEFAULT_INSTANCE, model: s.model || DEFAULT_MODEL };
  const thinking = s.options?.thinking;
  if (thinking) sel.options = [{ id: 'thinking', value: thinking }];
  return sel;
}

async function runTurn(s, text, promptId) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 追加消息时以当前已有回答为基线，避免把上一轮内容当增量重发
  let baseline = '';
  if (s.threadId) {
    try { baseline = assistantText(await oc.ok('orchestration.getThreadProjection', { threadId: s.threadId })); }
    catch { baseline = ''; }
  }

  // 1) 确保有 DeepAI 线程
  if (!s.threadId) {
    s.projectId ||= await projectFor(s.cwd);
    const launched = await oc.ok('orchestration.launchThread', {
      commandId: randomUUID(),
      projectId: s.projectId,
      title: (text.split('\n')[0] || 'Antumi').slice(0, 60) || 'Antumi',
      generateTitle: false,
      modelSelection: modelSelectionFor(s),
      runtimeMode: MODE_TO_RUNTIME[s.mode] || 'auto',
      interactionMode: 'default',
      workspaceStrategy: { type: 'root' },
      initialMessage: { text, attachments: [] }
    });
    s.threadId = launched.threadId;
    store[s.id] = { threadId: s.threadId, projectId: s.projectId, cwd: s.cwd };
    saveStore(store);
    log('新线程 ' + s.threadId);
  } else {
    // message.dispatch 只把这一轮“预备”好（status=preparing），必须再发
    // prepared-run.release 才会真正启动；少了这步轮次永远停在 preparing。
    await oc.ok('orchestration.dispatchCommand', {
      type: 'message.dispatch', createdBy: 'user', creationSource: 'web',
      commandId: randomUUID(), threadId: s.threadId,
      messageId: 'message:' + randomUUID(), text, attachments: [], modelSelection: modelSelectionFor(s),
      dispatchMode: { type: 'defer_start', workspaceStrategy: { type: 'root' } }
    });
    let released = false;
    for (let k = 0; k < 60 && !released; k++) {
      await sleep(150);
      let proj;
      try { proj = await oc.ok('orchestration.getThreadProjection', { threadId: s.threadId }); }
      catch { continue; }
      const runs = proj.runs || [];
      const waiting = runs.find((r) => r.status === 'preparing');
      if (waiting) {
        await oc.ok('orchestration.dispatchCommand', {
          type: 'prepared-run.release', commandId: randomUUID(),
          threadId: s.threadId, runId: waiting.id
        });
        released = true;
        log('已释放 run ' + waiting.id.split(':').pop());
      } else if (runs.some((r) => r.status === 'running')) break;
    }
    if (!released) log('警告：没找到待释放的 run');
  }

  // 2) 轮询投影，把增量作为 agent_message_chunk 推给 Antumi
  let shown = baseline;
  let firstAt = Date.now();
  for (;;) {
    if (s.cancelled) break;
    await sleep(POLL_MS);
    let proj;
    try { proj = await oc.ok('orchestration.getThreadProjection', { threadId: s.threadId }); }
    catch (e) { log('投影失败: ' + e.message); continue; }
    const full = assistantText(proj);
    if (full.length > shown.length && full.startsWith(shown)) {
      notify('session/update', { sessionId: s.id, update: {
        sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: full.slice(shown.length) }
      } });
      shown = full;
    } else if (full.length > shown.length) {
      // 非前缀场景（极少）：整段重发
      shown = full;
    }
    // 客户端在等审批：把 runtime request 翻成 ACP 的 session/request_permission，
    // Antumi 的回答在 handle() 里收到后再发 runtime-request.respond。
    for (const req of proj.runtimeRequests || []) {
      if (req.status !== 'pending' || req.kind !== 'command') continue;
      if ([...pendingApprovals.values()].some((p) => p.requestId === req.id)) continue;
      const providerSessionId = req.responseCapability?.providerSessionId;
      if (!providerSessionId) continue;
      const item = (proj.turnItems || []).find((t) => t.type === 'approval_request' && t.requestId === req.id);
      const tool = [...(proj.turnItems || [])].reverse().find((t) => t.type === 'tool_call' && t.status === 'running');
      const parseCommand = (value) => {
        if (!value) return null;
        try { const parsed = JSON.parse(value); if (parsed && typeof parsed.command === 'string') return parsed; } catch { /* 不是 JSON */ }
        return null;
      };
      const parsed = parseCommand(item?.prompt) || parseCommand(tool?.input);
      const title = parsed?.command || item?.prompt || tool?.title || '需要批准';
      const rawInput = parsed ?? (tool?.input ? { command: tool.input } : undefined);
      const kind = req.kind === 'file-change' ? 'edit' : req.kind === 'file-read' ? 'read' : req.kind === 'command' ? 'execute' : 'other';
      const acpId = ++acpSeq;
      pendingApprovals.set(acpId, { requestId: req.id, providerSessionId, sessionId: s.id, threadId: s.threadId });
      send({
        jsonrpc: '2.0', id: acpId, method: 'session/request_permission',
        params: {
          sessionId: s.id,
          toolCall: { toolCallId: req.nativeRequestRef?.nativeId || req.id, title, kind, ...(rawInput ? { rawInput } : {}) },
          options: [
            { optionId: 'allow', name: '允许', kind: 'allow_once' },
            { optionId: 'allow-session', name: '本会话允许', kind: 'allow_always' },
            { optionId: 'deny', name: '拒绝', kind: 'reject_once' }
          ]
        }
      });
      log('审批请求 ' + req.kind + ' ' + String(req.id).slice(-16));
    }

    // 取序号最大的那一轮（可能还有更早遗留的 queued run）
    const runs = proj.runs || [];
    const run = runs.reduce((a, b) => ((b.ordinal ?? 0) >= (a.ordinal ?? 0) ? b : a), {});
    if (run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled') break;
    if (Date.now() - firstAt > 15 * 60 * 1000) { log('单轮超时，放弃'); break; }
  }
  if (s.cancelled) { s.cancelled = false; return { stopReason: 'cancelled' }; }
  return { stopReason: 'end_turn' };
}

/* ───────────────── 主循环 ───────────────── */
async function handle(frame) {
  const { id, method, params } = frame;
  // Antumi 对 session/request_permission 的回答：翻成 DeepAI 的 runtime-request.respond。
  if (id !== undefined && method === undefined && pendingApprovals.has(id)) {
    const p = pendingApprovals.get(id);
    pendingApprovals.delete(id);
    const outcome = frame.result?.outcome;
    const optionId = outcome?.outcome === 'selected' ? outcome.optionId : null;
    const decision = optionId === 'allow-session' ? 'acceptForSession' : optionId === 'allow' ? 'accept' : optionId === 'deny' ? 'decline' : 'cancel';
    try {
      await oc.ok('orchestration.dispatchCommand', {
        type: 'runtime-request.respond', commandId: randomUUID(),
        threadId: p.threadId,
        providerSessionId: p.providerSessionId, requestId: p.requestId, decision
      });
      log('审批 ' + decision + ' ' + String(p.requestId).slice(-16));
    } catch (e) { log('审批响应失败: ' + (e.message || e)); }
    return;
  }
  if (method !== 'initialize') log('← ' + method + (params?.sessionId ? ' sid=' + String(params.sessionId).slice(0, 8) : ''));
  if (method === 'initialize') {
    return reply(id, {
      protocolVersion: 1,
      agentCapabilities: { loadSession: true, promptCapabilities: { image: false, audio: false, embeddedContext: false } },
      authMethods: []
    });
  }
  if (method === 'antumi/list_models') {
    try {
      cachedModels = await listModels();
      log('列模型 ' + cachedModels.length + ' 个');
      return reply(id, { models: cachedModels });
    } catch (e) {
      log('列模型失败: ' + (e.message || e));
      return reply(id, { models: [] });
    }
  }
  if (method === 'session/set_model') {
    const s = sessions.get(params?.sessionId);
    if (s && params?.modelId) {
      s.model = params.modelId;
      // 换模型后若原档位不在新模型的档位里就丢掉，免得上游拒绝
      const entry = cachedModels.find((m) => m.value === s.model);
      const allowed = entry?.configOptions?.[0]?.options?.map((o) => o.value) || [];
      if (s.options?.thinking && allowed.length && !allowed.includes(s.options.thinking)) delete s.options.thinking;
      log('模型切到 ' + s.model + (s.options?.thinking ? ' / ' + s.options.thinking : ''));
    }
    return reply(id, {});
  }
  if (method === 'session/new' || method === 'session/load' || method === 'session/resume') {
    const asked = method !== 'session/new' ? params?.sessionId : undefined;
    const sid = (asked && (sessions.has(asked) || store[asked])) ? asked : randomUUID();
    const s = sessions.get(sid) || { id: sid, cwd: params?.cwd || process.cwd(), mode: 'default' };
    s.cwd = params?.cwd || s.cwd;
    if (!s.threadId && store[sid]?.threadId) {
      s.threadId = store[sid].threadId;
      s.projectId = store[sid].projectId;
      log('恢复 DeepAI 线程 ' + s.threadId);
    }
    sessions.set(sid, s);
    // 模型清单与档位必须是 session/new 的 configOptions（category:model / thought_level），
    // Antumi 的 publishConfig 从这里生成给 UI 的模型选择器；antumi/list_models 只补每个模型的档位。
    let models = cachedModels;
    if (!models.length) {
      try { models = cachedModels = await listModels(); } catch (e) { log('取模型失败: ' + (e.message || e)); models = []; }
    }
    const first = models[0];
    const thought = first?.configOptions?.[0];
    const current = s.model || first?.value;
    const curThought = thought
      ? (s.options?.thinking
          || thought.options.find((o) => o.isDefault)?.value
          || thought.options[0]?.value)
      : null;
    const configOptions = [
      { type: 'select', id: 'permissionMode', name: 'Permission Mode', category: 'mode', currentValue: s.mode,
        options: [
          { value: 'default', name: 'Ask', description: '敏感操作前询问' },
          { value: 'auto', name: 'Auto', description: '常规操作自动执行' },
          { value: 'bypassPermissions', name: 'Bypass', description: '全部放行' }
        ] }
    ];
    if (models.length) {
      configOptions.push({
        type: 'select', id: 'model', name: 'Model', category: 'model', currentValue: current,
        options: models.map((m) => ({ value: m.value, name: m.name }))
      });
    }
    if (thought) {
      configOptions.push({
        type: 'select', id: thought.id, name: thought.name, category: 'thought_level', currentValue: curThought,
        options: thought.options.map((o) => ({ value: o.value, name: o.name }))
      });
    }
    return reply(id, { sessionId: sid, configOptions });
  }
  if (method === 'session/set_config_option') {
    const s = sessions.get(params?.sessionId);
    if (s && params?.configId === 'permissionMode' && params.value) s.mode = params.value;
    if (s && params?.configId === 'model' && params.value) s.model = params.value;
    if (s && params?.configId === 'thinking' && params.value) { s.options = s.options || {}; s.options.thinking = params.value; log('档位 ' + params.value); }
    return reply(id, {});
  }
  if (method === 'session/prompt') {
    const s = sessions.get(params?.sessionId);
    if (!s) return replyErr(id, -32602, 'unknown session');
    const text = promptText(params.prompt);
    if (!text.trim()) return reply(id, { stopReason: 'end_turn' });
    try {
      const r = await runTurn(s, text, id);
      return reply(id, r);
    } catch (e) {
      log('prompt 失败: ' + (e.stack || e.message));
      return replyErr(id, -32603, String(e.message || e).slice(0, 500));
    }
  }
  if (method === 'session/cancel') {
    const s = sessions.get(params?.sessionId);
    if (s) {
      s.cancelled = true;
      if (s.threadId) {
        try { await oc.ok('orchestration.dispatchCommand', { type: 'thread.stop', commandId: randomUUID(), threadId: s.threadId }); }
        catch (e) { log('stop 失败: ' + e.message); }
      }
    }
    return reply(id, {});
  }
  if (id !== undefined) return replyErr(id, -32601, 'method not supported: ' + method);
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  inBuf.text += chunk;
  for (const raw of extractFrames()) {
    let f; try { f = JSON.parse(raw); } catch { continue; }
    handle(f).catch((e) => log('handle 异常: ' + (e.stack || e.message)));
  }
});
process.stdin.on('end', () => process.exit(0));
process.on('uncaughtException', (e) => log('uncaught: ' + (e.stack || e.message)));
process.on('unhandledRejection', (e) => log('unhandled: ' + (e && (e.stack || e.message))));
log('bridge 就绪 pid=' + process.pid + ' cli=' + DEEPAI_CLI);
