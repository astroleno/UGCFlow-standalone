/**
 * WebSocket 客户端封装
 * 
 * 功能：
 * - 自动重连（指数退避）
 * - 心跳检测
 * - 消息队列（重连后发送）
 */

export interface WsMessage {
  type: string;
  [key: string]: any;
}

export type WsMessageHandler = (message: WsMessage) => void;

class WebSocketClient {
  private ws: WebSocket | null = null;
  private url: string;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = Infinity;
  private reconnectDelay = 1000; // 1秒
  private maxReconnectDelay = 30000; // 30秒
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private messageHandlers: Set<WsMessageHandler> = new Set();
  private pendingMessages: WsMessage[] = [];
  private isConnecting = false;
  private onReconnectCallback: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
  }

  /**
   * 连接 WebSocket
   */
  connect(): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN || this.isConnecting) {
      return Promise.resolve();
    }

    this.isConnecting = true;

    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url);

        this.ws.onopen = () => {
          console.log('[WebSocket] 连接成功');
          this.isConnecting = false;
          this.reconnectAttempts = 0;
          this.reconnectDelay = 1000;
          
          // 发送待发送的消息
          this.pendingMessages.forEach(msg => {
            this.send(msg);
          });
          this.pendingMessages = [];
          
          // 启动心跳
          this.startHeartbeat();
          
          // 触发重连回调
          if (this.onReconnectCallback) {
            this.onReconnectCallback();
          }
          
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const message: WsMessage = JSON.parse(event.data);
            
            // 忽略心跳响应
            if (message.type === 'pong') {
              return;
            }
            
            // 调用所有消息处理器
            this.messageHandlers.forEach(handler => {
              try {
                handler(message);
              } catch (error) {
                console.error('[WebSocket] 消息处理器错误:', error);
              }
            });
          } catch (error) {
            console.error('[WebSocket] 消息解析失败:', error);
          }
        };

        this.ws.onerror = (error) => {
          console.error('[WebSocket] 连接错误:', error);
          this.isConnecting = false;
          reject(error);
        };

        this.ws.onclose = () => {
          console.log('[WebSocket] 连接关闭');
          this.isConnecting = false;
          this.stopHeartbeat();
          
          // 自动重连
          if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.scheduleReconnect();
          }
        };
      } catch (error) {
        this.isConnecting = false;
        reject(error);
      }
    });
  }

  /**
   * 断开连接
   */
  disconnect() {
    this.maxReconnectAttempts = 0; // 阻止自动重连
    this.stopHeartbeat();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  /**
   * 发送消息
   */
  send(message: WsMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      // 连接未建立，加入待发送队列
      this.pendingMessages.push(message);
    }
  }

  /**
   * 订阅消息
   */
  onMessage(handler: WsMessageHandler) {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  /**
   * 设置重连回调
   */
  onReconnect(callback: () => void) {
    this.onReconnectCallback = callback;
  }

  /**
   * 启动心跳
   */
  private startHeartbeat() {
    this.stopHeartbeat();
    this.pingInterval = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.send({ type: 'ping' });
      }
    }, 30000); // 30秒
  }

  /**
   * 停止心跳
   */
  private stopHeartbeat() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  /**
   * 安排重连（指数退避）
   */
  private scheduleReconnect() {
    this.reconnectAttempts++;
    const delay = Math.min(
      this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1),
      this.maxReconnectDelay
    );
    
    console.log(`[WebSocket] ${delay}ms 后重连（第 ${this.reconnectAttempts} 次）...`);
    
    setTimeout(() => {
      if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
        this.connect().catch(error => {
          console.error('[WebSocket] 重连失败:', error);
        });
      }
    }, delay);
  }

  /**
   * 获取连接状态
   */
  getState(): number {
    return this.ws?.readyState ?? WebSocket.CLOSED;
  }

  /**
   * 是否已连接
   */
  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}

// 创建全局实例：开发时走 Vite 代理 (/ws)，生产时用当前 host
const wsClient = new WebSocketClient(
  (typeof window !== 'undefined' && window.location)
    ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`
    : 'ws://localhost:3002/ws'
);

export default wsClient;
