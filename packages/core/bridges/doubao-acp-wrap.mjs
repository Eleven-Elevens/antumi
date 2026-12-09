// 豆包官方 CLI（`doubao acp serve`）的薄包装。
//
// 它本身是标准 ACP 服务端，但**没有模型目录 RPC**：Antumi 只有先拿到目录，
// 才能给每个模型显示各自的思考档位（efforts），否则只有当前模型有档位。
// 这里补一个 `antumi/list_models`，数据来自 `doubao model list`。
//
// 两个必须注意的点：
// 1. `doubao model list` 走管道会触发它自家的 `overlapped output handles` 错误 →
//    stdout 必须重定向到文件。
// 2. 它和 `acp serve` **不能同时跑**（抢同一个共享服务，list 会报「无法启动主任务」）→
//    必须在 spawn acp serve **之前**先把目录取好，并缓存到 ~/.antumi/doubao-models.json。
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const RUN = process.env.DOUBAO_RUN_CJS
  || 'C:/Program Files/nodejs/node_modules/@bytedance/doubao-cli/scripts/run.cjs';
const HOME = path.join(os.homedir(), '.antumi');
const CACHE = path.join(HOME, 'doubao-models.json');
const OUT = path.join(HOME, 'doubao-model-list.txt');

const LEVEL_NAMES = { off: 'Off', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra High', max: 'Max' };

function parse(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\S+)\s+(.+?)\s+(?:\(default\)\s+)?efforts:\s*(.+)$/);
    if (!m) continue;
    const levels = m[3].split(',').map((s) => s.trim()).filter(Boolean);
    rows.push({
      value: m[1],
      name: m[2].replace(/\s+\(default\)$/, '').trim(),
      configOptions: levels.length
        ? [{
            id: 'effort',
            name: 'Thinking',
            category: 'thought_level',
            options: levels.map((v) => ({ value: v, name: LEVEL_NAMES[v] || v }))
          }]
        : []
    });
  }
  return rows;
}

function readCache() {
  try {
    const rows = JSON.parse(readFileSync(CACHE, 'utf8'));
    return Array.isArray(rows) && rows.length ? rows : null;
  } catch { return null; }
}

function listModels() {
  try { rmSync(OUT, { force: true }); } catch {}
  try {
    // stdout/stderr 直接给文件句柄：走管道会触发它家的 overlapped output handles 错误
    const fd = openSync(OUT, 'w');
    try { spawnSync('cmd.exe', ['/c', 'doubao model list'], { stdio: ['ignore', fd, fd], timeout: 90000, windowsHide: true }); }
    finally { closeSync(fd); }
    const rows = parse(readFileSync(OUT, 'utf8'));
    if (rows.length) {
      try { mkdirSync(HOME, { recursive: true }); writeFileSync(CACHE, JSON.stringify(rows), 'utf8'); } catch {}
      return rows;
    }
  } catch {}
  return readCache() || [];
}

// 必须在 acp serve 起来之前取（两者共用共享服务，会打架）
const models = listModels();

const child = spawn(process.execPath, [RUN, 'acp', 'serve'], {
  stdio: ['pipe', 'pipe', 'pipe'],
  windowsHide: true,
  env: process.env
});

child.on('error', (e) => {
  process.stderr.write('[doubao-wrap] 启动失败: ' + (e.message || e) + '\n');
  process.exit(1);
});

const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');

let buf = '';
process.stdin.on('data', (chunk) => {
  buf += chunk.toString('utf8');
  let at;
  while ((at = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, at);
    buf = buf.slice(at + 1);
    if (!line.trim()) continue;
    let frame;
    try { frame = JSON.parse(line); } catch { child.stdin.write(line + '\n'); continue; }
    if (frame.method === 'antumi/list_models') {
      reply(frame.id, { models });
      continue;
    }
    child.stdin.write(line + '\n');
  }
});
process.stdin.on('end', () => { try { child.stdin.end(); } catch {} });

let outBuf = '';
child.stdout.on('data', (chunk) => {
  outBuf += chunk.toString('utf8');
  let at;
  while ((at = outBuf.indexOf('\n')) >= 0) {
    const line = outBuf.slice(0, at);
    outBuf = outBuf.slice(at + 1);
    if (line.trim()) process.stdout.write(line + '\n');
  }
});
child.stderr.on('data', (chunk) => process.stderr.write(chunk));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));

const stop = () => { try { child.kill(); } catch {} };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
process.on('exit', stop);
