/**
 * WebSocket 服务端
 * 
 * 功能：
 * - 管理 WebSocket 连接
 * - 监听 TaskQueue 事件并广播
 * - 心跳检测（30秒 ping）
 * 
 * 消息协议：
 * - 客户端 → 服务端: { type: 'subscribe', projectId: 'xxx' }
 * - 服务端 → 客户端: { type: 'task:created', ... }
 */

const WebSocket = require('ws');
const channels = require('./channels');

class WebSocketServer {
  constructor() {
    this.wss = null;
    this.pingInterval = null;
    this.pingTimeout = 30000; // 30秒
  }

  /**
   * 启动 WebSocket 服务
   * @param {http.Server} server - HTTP 服务器实例
   */
  start(server) {
    this.wss = new WebSocket.Server({ 
      server,
      path: '/ws',
    });

    this.wss.on('connection', (ws, req) => {
      console.log(`[WebSocket] 新连接: ${req.socket.remoteAddress}`);
      
      // 设置心跳
      this._setupHeartbeat(ws);
      
      // 处理消息
      ws.on('message', (data) => {
        try {
          const message = JSON.parse(data.toString());
          this._handleMessage(ws, message);
        } catch (error) {
          console.error('[WebSocket] 消息解析失败:', error);
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Invalid message format',
          }));
        }
      });
      
      // 处理断开
      ws.on('close', () => {
        console.log('[WebSocket] 连接断开');
        channels.removeConnection(ws);
      });
      
      // 处理错误
      ws.on('error', (error) => {
        console.error('[WebSocket] 错误:', error);
        channels.removeConnection(ws);
      });
      
      // 发送连接确认
      ws.send(JSON.stringify({
        type: 'connected',
        message: 'WebSocket connected',
      }));
    });

    console.log('[WebSocket] 服务已启动: /ws');
  }

  /**
   * 设置心跳检测
   * @param {WebSocket} ws - WebSocket 连接
   */
  _setupHeartbeat(ws) {
    ws.isAlive = true;
    
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    
    // 每 30 秒发送 ping
    const pingTimer = setInterval(() => {
      if (ws.isAlive === false) {
        clearInterval(pingTimer);
        ws.terminate();
        channels.removeConnection(ws);
        return;
      }
      
      ws.isAlive = false;
      ws.ping();
    }, this.pingTimeout);
    
    ws.on('close', () => {
      clearInterval(pingTimer);
    });
  }

  /**
   * 处理客户端消息
   * @param {WebSocket} ws - WebSocket 连接
   * @param {object} message - 消息对象
   */
  _handleMessage(ws, message) {
    const { type, projectId } = message;
    
    switch (type) {
      case 'subscribe':
        if (!projectId) {
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Missing projectId',
          }));
          return;
        }
        channels.subscribe(projectId, ws);
        ws.send(JSON.stringify({
          type: 'subscribed',
          projectId,
        }));
        break;
        
      case 'unsubscribe':
        if (projectId) {
          channels.unsubscribe(projectId, ws);
          ws.send(JSON.stringify({
            type: 'unsubscribed',
            projectId,
          }));
        }
        break;
        
      case 'subscribe_all':
        channels.subscribeAll(ws);
        ws.send(JSON.stringify({
          type: 'subscribed_all',
        }));
        break;
        
      default:
        ws.send(JSON.stringify({
          type: 'error',
          message: `Unknown message type: ${type}`,
        }));
    }
  }

  /**
   * 广播任务事件
   * @param {string} eventType - 事件类型
   * @param {object} data - 事件数据
   */
  broadcastTaskEvent(eventType, data) {
    const message = {
      type: eventType,
      ...data,
    };
    
    if (data.projectId) {
      channels.broadcast(data.projectId, message);
    } else {
      channels.broadcastToAll(message);
    }
  }

  /**
   * 停止 WebSocket 服务
   */
  stop() {
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }
}

module.exports = new WebSocketServer();
