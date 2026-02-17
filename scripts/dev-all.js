#!/usr/bin/env node
'use strict';

/**
 * scripts/dev-all.js
 *
 * 功能：并行启动后端与前端开发服务，并提供稳定的日志、就绪提示与优雅退出。
 * 设计目标：
 * - 不依赖 npm-run-all（避免某些环境下的子进程管理问题）
 * - 子进程日志实时可见，且带来源前缀
 * - 启动前做端口预检，失败时快速给出明确原因
 * - Ctrl+C 时优雅退出，避免残留进程
 */

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const SERVER_ENTRY = path.join(ROOT_DIR, 'server', 'index.js');
const VITE_BIN = path.join(FRONTEND_DIR, 'node_modules', 'vite', 'bin', 'vite.js');

const FRONTEND_PORT = Number(process.env.FRONTEND_PORT || 6688);
const FRONTEND_HOST = process.env.FRONTEND_HOST || '127.0.0.1';
const SERVER_BASE_PORT = Number(process.env.PORT || 6689);
const SERVER_PORT_SCAN_END = Number(process.env.SERVER_PORT_SCAN_END || (SERVER_BASE_PORT + 200));
const FRONTEND_PORT_SCAN_END = Number(process.env.FRONTEND_PORT_SCAN_END || (FRONTEND_PORT + 50));

let shuttingDown = false;
let exitCode = 0;
const children = [];

let serverReadyPort = null;
let frontendReadyUrl = null;
let hasPrintedReady = false;

function stripAnsi(input) {
  return input.replace(/\x1B\[[0-9;]*m/g, '');
}

function log(msg) {
  console.log(`[dev-all] ${msg}`);
}

function warn(msg) {
  console.warn(`[dev-all] ${msg}`);
}

function fail(msg) {
  console.error(`[dev-all] ${msg}`);
}

function isChildAlive(child) {
  return child.exitCode == null && child.signalCode == null;
}

function terminateChildren(signal) {
  for (const child of children) {
    if (isChildAlive(child)) {
      child.kill(signal);
    }
  }
}

function finishWhenChildrenExit() {
  const timer = setInterval(() => {
    const hasAlive = children.some(isChildAlive);
    if (!hasAlive) {
      clearInterval(timer);
      process.exit(exitCode);
    }
  }, 80);
  timer.unref();
}

function shutdown(code, reason) {
  if (shuttingDown) return;
  shuttingDown = true;
  exitCode = code;
  if (reason) {
    log(reason);
  }

  terminateChildren('SIGTERM');

  const killTimer = setTimeout(() => {
    terminateChildren('SIGKILL');
  }, 3000);
  killTimer.unref();

  finishWhenChildrenExit();
}

function maybePrintReadySummary() {
  if (hasPrintedReady || !serverReadyPort || !frontendReadyUrl) return;
  hasPrintedReady = true;

  log('前后端已启动完成。');
  log(`前端地址: ${frontendReadyUrl}`);
  log(`后端地址: http://localhost:${serverReadyPort}`);
}

function inspectReady(tag, cleanLine) {
  if (tag === 'server') {
    const m = cleanLine.match(/UGC Flow server running on http:\/\/localhost:(\d+)/);
    if (m) {
      serverReadyPort = Number(m[1]);
      maybePrintReadySummary();
    }
  }

  if (tag === 'dev') {
    const localMatch = cleanLine.match(/Local:\s*(https?:\/\/\S+)/i);
    if (localMatch) {
      frontendReadyUrl = localMatch[1];
      maybePrintReadySummary();
      return;
    }

    // 兜底：Vite 在部分终端/版本下输出格式会有差异。
    const urlMatch = cleanLine.match(/(https?:\/\/(?:localhost|127\.0\.0\.1):\d+\/?)/i);
    if (urlMatch && !frontendReadyUrl) {
      frontendReadyUrl = urlMatch[1];
      maybePrintReadySummary();
    }
  }
}

function wireOutput(child, tag) {
  const bind = (stream, method) => {
    if (!stream) return;
    let buffer = '';

    stream.on('data', (chunk) => {
      buffer += chunk.toString();
      const parts = buffer.split(/\r?\n/);
      buffer = parts.pop() || '';

      for (const rawLine of parts) {
        const cleanLine = stripAnsi(rawLine);
        console[method](`[${tag}] ${rawLine}`);
        inspectReady(tag, cleanLine);
      }
    });

    stream.on('end', () => {
      if (!buffer) return;
      const cleanLine = stripAnsi(buffer);
      console[method](`[${tag}] ${buffer}`);
      inspectReady(tag, cleanLine);
      buffer = '';
    });
  };

  bind(child.stdout, 'log');
  bind(child.stderr, 'error');
}

function startProcess(tag, command, args, cwd, extraEnv) {
  log(`启动 ${tag}: ${command} ${args.join(' ')}`);

  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...(extraEnv || {}) },
    stdio: ['inherit', 'pipe', 'pipe'],
  });

  children.push(child);
  wireOutput(child, tag);

  child.on('error', (err) => {
    fail(`${tag} 启动失败: ${err.message}`);
    shutdown(1);
  });

  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    fail(`${tag} 进程退出 (code=${code ?? 'null'}, signal=${signal ?? 'null'})`);
    shutdown(code === 0 ? 1 : (code || 1), `${tag} 意外退出，正在停止其余进程...`);
  });

  return child;
}

function getListeningPortsByLsof(start, end) {
  const result = spawnSync(
    'lsof',
    ['-nP', `-iTCP:${start}-${end}`, '-sTCP:LISTEN'],
    { encoding: 'utf8' },
  );

  if (result.error) return null;

  // lsof 在“无匹配”场景会返回非 0，但 stdout 通常只有表头或为空。
  const output = result.stdout || '';
  const lines = output.split(/\r?\n/).filter(Boolean);
  const used = new Set();

  for (const line of lines) {
    const match = line.match(/:(\d+)\s+\(LISTEN\)\s*$/);
    if (match) {
      used.add(Number(match[1]));
    }
  }
  return used;
}

function choosePort(preferred, scanEnd, label, reserved) {
  const used = getListeningPortsByLsof(preferred, scanEnd);
  if (used == null) {
    if (!reserved.has(preferred)) {
      warn(`无法使用 lsof 预检 ${label} 端口，将继续使用 ${preferred} 并由子进程自行处理。`);
      return preferred;
    }
    for (let port = preferred + 1; port <= scanEnd; port++) {
      if (!reserved.has(port)) {
        warn(`无法使用 lsof 预检 ${label} 端口，且 ${preferred} 已被内部保留，改用 ${port}。`);
        return port;
      }
    }
    warn(`无法使用 lsof 预检 ${label} 端口且无可选端口，将继续尝试 ${preferred}。`);
    return preferred;
  }

  if (!used.has(preferred) && !reserved.has(preferred)) {
    return preferred;
  }

  for (let port = preferred + 1; port <= scanEnd; port++) {
    if (!used.has(port) && !reserved.has(port)) {
      warn(`${label} 默认端口 ${preferred} 被占用，自动切换到 ${port}。`);
      return port;
    }
  }

  warn(`${label} 端口 ${preferred}-${scanEnd} 均已占用，将继续尝试 ${preferred}。`);
  return preferred;
}

async function preflight() {
  if (!fs.existsSync(SERVER_ENTRY)) {
    throw new Error(`未找到后端入口文件: ${SERVER_ENTRY}`);
  }

  if (!fs.existsSync(VITE_BIN)) {
    throw new Error(
      `未找到 Vite 可执行文件: ${VITE_BIN}\n` +
      '请先在项目根目录执行 `pnpm install`（会自动安装 frontend 依赖）。',
    );
  }
}

async function main() {
  log('即将并行启动后端 (server) 与前端 (dev)...');
  await preflight();
  const reservedPorts = new Set();
  const selectedServerPort = choosePort(SERVER_BASE_PORT, SERVER_PORT_SCAN_END, '后端', reservedPorts);
  reservedPorts.add(selectedServerPort);
  const selectedFrontendPort = choosePort(FRONTEND_PORT, FRONTEND_PORT_SCAN_END, '前端', reservedPorts);

  process.on('SIGINT', () => shutdown(0, '收到 SIGINT，正在停止所有子进程...'));
  process.on('SIGTERM', () => shutdown(0, '收到 SIGTERM，正在停止所有子进程...'));

  log(`后端初始端口: ${selectedServerPort}`);
  log(`前端初始端口: ${selectedFrontendPort}`);

  startProcess(
    'server',
    process.execPath,
    [SERVER_ENTRY],
    ROOT_DIR,
    { PORT: String(selectedServerPort) },
  );
  startProcess(
    'dev',
    process.execPath,
    [VITE_BIN, '--host', FRONTEND_HOST, '--port', String(selectedFrontendPort)],
    FRONTEND_DIR,
    null,
  );
}

main().catch((err) => {
  fail('启动失败：');
  fail(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
