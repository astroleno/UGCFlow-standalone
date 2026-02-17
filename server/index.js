const express = require('express');
const cors = require('cors');
const path = require('path');
const net = require('net');
const http = require('http');
const config = require('./config');
const taskRecovery = require('./services/taskRecovery');

// ======== 全局错误与日志处理（方便排查启动失败原因）========
// 尽量在所有逻辑之前挂上监听器，捕获任何未处理的错误
process.on('uncaughtException', (err) => {
  console.error('[server] 未捕获异常 (uncaughtException)：', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[server] 未处理的 Promise 拒绝 (unhandledRejection)：', {
    reason,
    promise,
  });
});

// 启动入口日志，帮助确认脚本是否真正被执行
console.log('[server] 启动脚本 server/index.js 已加载，开始初始化服务组件...');

// 初始化任务队列
console.log('[server] 开始初始化任务队列和各类 Worker...');
const taskQueue = require('./queue');
const videoWorker = require('./workers/videoWorker');
const imageWorker = require('./workers/imageWorker');
const vlmWorker = require('./workers/vlmWorker');
const exportWorker = require('./workers/exportWorker');

// 注册 Workers
taskQueue.registerWorker('video', videoWorker);
taskQueue.registerWorker('image', imageWorker);
taskQueue.registerWorker('vlm', vlmWorker);
taskQueue.registerWorker('export', exportWorker);

// 初始化 WebSocket
console.log('[server] 初始化 WebSocket 服务...');
const wsServer = require('./ws/WebSocketServer');

// 监听 TaskQueue 事件并广播
taskQueue.on('task:created', (data) => {
  wsServer.broadcastTaskEvent('task:created', data);
});

taskQueue.on('task:started', (data) => {
  wsServer.broadcastTaskEvent('task:started', data);
});

taskQueue.on('task:progress', (data) => {
  wsServer.broadcastTaskEvent('task:progress', data);
});

taskQueue.on('task:completed', (data) => {
  wsServer.broadcastTaskEvent('task:completed', data);
});

taskQueue.on('task:failed', (data) => {
  wsServer.broadcastTaskEvent('task:failed', data);
});

taskQueue.on('task:retrying', (data) => {
  wsServer.broadcastTaskEvent('task:retrying', data);
});

taskQueue.on('task:stalled', (data) => {
  wsServer.broadcastTaskEvent('task:stalled', data);
});

const app = express();
console.log('[server] Express 应用已创建，开始注册中间件与路由...');

// 中间件
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: Date.now() });
});

// API 路由
app.use('/api/projects', require('./routes/projects'));
app.use('/api/upload', require('./routes/upload'));
app.use('/api/analyze', require('./routes/analyze'));
// TODO: Old Step routes - files removed, commented out to prevent startup crash
// app.use('/api/persona', require('./routes/persona'));
// app.use('/api/story', require('./routes/story'));
// app.use('/api/grid', require('./routes/grid'));
// app.use('/api/score', require('./routes/score'));
// app.use('/api/video', require('./routes/video'));
app.use('/api/sd2', require('./routes/sd2'));
// app.use('/api/draft', require('./routes/draft'));
// app.use('/api/templates', require('./routes/templates'));
app.use('/api/fission', require('./routes/fission'));

// 静态文件服务
app.use(express.static(config.PUBLIC_DIR, {
  etag: false,
  maxAge: 0,
  setHeaders: (res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  }
}));

// 前端静态文件（开发环境）
app.use(express.static(config.FRONTEND_DIR));

// SPA 路由回退
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'Not found' });
  }
  return res.sendFile(path.join(config.FRONTEND_DIR, 'index.html'));
});

// 错误处理
app.use((err, req, res, next) => {
  console.error('[api] error', err);
  res.status(500).json({ error: err.message || '服务器错误' });
});

/**
 * 检查端口是否可用
 * @param {number} port - 端口号
 * @returns {Promise<boolean>} 端口是否可用
 */
function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(port, () => {
      server.once('close', () => resolve(true));
      server.close();
    });
    server.on('error', () => resolve(false));
  });
}

/**
 * 启动服务器（带端口重试机制）
 */
async function startServer() {
  const basePort = config.PORT;
  const maxRetries = 10; // 最多尝试 10 个端口
  let port = basePort;

  try {
    console.log(`[server] 准备启动 HTTP 服务器，基础端口为 ${basePort}，最大重试 ${maxRetries} 次`);

    for (let i = 0; i < maxRetries; i++) {
      const available = await isPortAvailable(port);

      if (available) {
        console.log(`[server] 端口 ${port} 可用，开始创建 HTTP 服务器并挂载 WebSocket...`);
        const server = http.createServer(app);

        // 启动 WebSocket 服务
        wsServer.start(server);

        server.listen(port, async () => {
          // 写入实际端口供 Vite 代理读取（端口被占用时可能使用 3003 等）
          const fs = require('fs');
          const portFile = path.join(config.ROOT_DIR, 'data', '.server-port');
          try {
            fs.mkdirSync(path.dirname(portFile), { recursive: true });
            fs.writeFileSync(portFile, String(port));
          } catch (e) {
            console.warn('[server] 无法写入端口文件:', e.message);
          }
          console.log(`UGC Flow server running on http://localhost:${port}`);
          if (port !== basePort) {
            console.log(`⚠️  端口 ${basePort} 被占用，已使用端口 ${port}`);
          }
          console.log('Frontend: 请查看 dev-all 输出中的前端地址');
          console.log(`API: http://localhost:${port}/api`);
          console.log(`WebSocket: ws://localhost:${port}/ws`);

          // 启动后恢复未完成的任务
          console.log('\n[启动] 开始恢复未完成的任务...');
          try {
            const result = await taskRecovery.recover();
            console.log(
              `[启动] ✅ 任务恢复完成：${result.videoTasks} 个视频任务恢复轮询，${result.imageJobs} ` +
              '个图片任务标记为 interrupted',
            );
          } catch (error) {
            console.error('[启动] ❌ 任务恢复失败:', error);
          }
          // 裂变：清理僵尸变体（进程崩溃后 running 状态卡死）
          try {
            const variantDAO = require('./db/variantDAO');
            const zombieResult = variantDAO.recoverZombieVariants();
            if (zombieResult.recovered > 0) {
              console.log(`[启动] ✅ 裂变僵尸恢复：${zombieResult.recovered} 个变体重置为 failed`);
            }
          } catch (e) {
            console.warn('[启动] 裂变僵尸恢复跳过（可能表未创建）:', e.message);
          }
          console.log('');
        });
        return;
      }

      console.warn(`端口 ${port} 被占用，尝试下一个端口...`);
      port++;
    }

    console.error(`错误: 无法找到可用端口（已尝试 ${basePort}-${port - 1}）`);
    process.exit(1);
  } catch (e) {
    console.error('[server] 启动过程中发生致命错误：', e);
    process.exit(1);
  }
}

// 启动服务器
console.log('[server] 即将调用 startServer() 开始监听端口...');
startServer().catch((e) => {
  console.error('[server] startServer() Promise 被拒绝：', e);
  process.exit(1);
});
