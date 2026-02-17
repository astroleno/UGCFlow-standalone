/**
 * WebSocket 频道/订阅管理
 * 
 * 功能：
 * - 按 projectId 分组管理订阅
 * - 支持全局订阅
 * - 广播消息到指定频道或全局
 */

class ChannelManager {
  constructor() {
    // 频道订阅 { projectId: Set<WebSocket> }
    this.channels = new Map();
    
    // 全局订阅 Set<WebSocket>
    this.globalSubscribers = new Set();
  }

  /**
   * 订阅项目频道
   * @param {string} projectId - 项目ID
   * @param {WebSocket} ws - WebSocket 连接
   */
  subscribe(projectId, ws) {
    if (!this.channels.has(projectId)) {
      this.channels.set(projectId, new Set());
    }
    this.channels.get(projectId).add(ws);
    console.log(`[ChannelManager] 订阅项目: ${projectId}, 当前订阅数: ${this.channels.get(projectId).size}`);
  }

  /**
   * 取消订阅项目频道
   * @param {string} projectId - 项目ID
   * @param {WebSocket} ws - WebSocket 连接
   */
  unsubscribe(projectId, ws) {
    if (this.channels.has(projectId)) {
      this.channels.get(projectId).delete(ws);
      if (this.channels.get(projectId).size === 0) {
        this.channels.delete(projectId);
      }
    }
  }

  /**
   * 订阅全局频道
   * @param {WebSocket} ws - WebSocket 连接
   */
  subscribeAll(ws) {
    this.globalSubscribers.add(ws);
    console.log(`[ChannelManager] 订阅全局, 当前订阅数: ${this.globalSubscribers.size}`);
  }

  /**
   * 取消订阅全局频道
   * @param {WebSocket} ws - WebSocket 连接
   */
  unsubscribeAll(ws) {
    this.globalSubscribers.delete(ws);
  }

  /**
   * 广播消息到指定项目频道
   * @param {string} projectId - 项目ID
   * @param {object} message - 消息对象
   */
  broadcastToProject(projectId, message) {
    const subscribers = this.channels.get(projectId);
    if (subscribers) {
      const data = JSON.stringify(message);
      for (const ws of subscribers) {
        if (ws.readyState === 1) { // WebSocket.OPEN
          ws.send(data);
        }
      }
    }
  }

  /**
   * 广播消息到全局频道
   * @param {object} message - 消息对象
   */
  broadcastToAll(message) {
    const data = JSON.stringify(message);
    for (const ws of this.globalSubscribers) {
      if (ws.readyState === 1) { // WebSocket.OPEN
        ws.send(data);
      }
    }
  }

  /**
   * 广播消息到指定项目和全局
   * @param {string} projectId - 项目ID
   * @param {object} message - 消息对象
   */
  broadcast(projectId, message) {
    this.broadcastToProject(projectId, message);
    this.broadcastToAll(message);
  }

  /**
   * 移除 WebSocket 连接（清理所有订阅）
   * @param {WebSocket} ws - WebSocket 连接
   */
  removeConnection(ws) {
    // 从所有项目频道移除
    for (const [projectId, subscribers] of this.channels.entries()) {
      subscribers.delete(ws);
      if (subscribers.size === 0) {
        this.channels.delete(projectId);
      }
    }
    
    // 从全局订阅移除
    this.globalSubscribers.delete(ws);
  }

  /**
   * 获取统计信息
   * @returns {object} 统计信息
   */
  getStats() {
    return {
      projectChannels: this.channels.size,
      globalSubscribers: this.globalSubscribers.size,
      totalSubscriptions: Array.from(this.channels.values()).reduce((sum, set) => sum + set.size, 0) + this.globalSubscribers.size,
    };
  }
}

module.exports = new ChannelManager();
