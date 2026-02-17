/**
 * WebSocket Hook
 * 
 * 功能：
 * - 自动连接/重连
 * - 订阅项目事件
 * - 断连重连后全量 Refetch（原则 3）
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import wsClient, { WsMessage, WsMessageHandler } from '../services/wsClient';
import { api } from '../services/api';

interface UseWebSocketOptions {
  /** 项目ID（订阅项目事件） */
  projectId?: string | null;
  /** 是否订阅全局事件 */
  subscribeAll?: boolean;
  /** 消息处理器 */
  onMessage?: WsMessageHandler;
  /** 重连回调（用于全量 Refetch） */
  onReconnect?: () => void;
}

export function useWebSocket(options: UseWebSocketOptions = {}) {
  const { projectId, subscribeAll = false, onMessage, onReconnect } = options;
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [lastMessage, setLastMessage] = useState<WsMessage | null>(null);
  const onMessageRef = useRef(onMessage);
  const onReconnectRef = useRef(onReconnect);

  // 更新 ref
  useEffect(() => {
    onMessageRef.current = onMessage;
    onReconnectRef.current = onReconnect;
  }, [onMessage, onReconnect]);

  // 连接 WebSocket
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;

    const connect = async () => {
      try {
        setReconnecting(true);
        await wsClient.connect();
        setConnected(true);
        setReconnecting(false);
      } catch (error) {
        console.error('[useWebSocket] 连接失败:', error);
        setReconnecting(true);
      }
    };

    // 设置重连回调（全量 Refetch）
    wsClient.onReconnect(async () => {
      console.log('[useWebSocket] 重连成功，开始全量 Refetch...');
      
      // 全量 Refetch 项目状态
      if (projectId) {
        try {
          await api.getProject(projectId);
          await api.getProjectTasks(projectId);
        } catch (error) {
          console.error('[useWebSocket] Refetch 失败:', error);
        }
      }
      
      // 重新订阅
      if (projectId) {
        wsClient.send({ type: 'subscribe', projectId });
      }
      if (subscribeAll) {
        wsClient.send({ type: 'subscribe_all' });
      }
      
      // 触发用户回调
      if (onReconnectRef.current) {
        onReconnectRef.current();
      }
    });

    // 订阅消息
    unsubscribe = wsClient.onMessage((message) => {
      setLastMessage(message);
      
      if (onMessageRef.current) {
        onMessageRef.current(message);
      }
    });

    // 连接
    connect();

    // 清理
    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, []); // 只在组件挂载时连接一次

  // 订阅/取消订阅项目
  useEffect(() => {
    if (!connected) return;

    if (projectId) {
      wsClient.send({ type: 'subscribe', projectId });
      return () => {
        wsClient.send({ type: 'unsubscribe', projectId });
      };
    }
  }, [connected, projectId]);

  // 订阅全局事件
  useEffect(() => {
    if (!connected || !subscribeAll) return;

    wsClient.send({ type: 'subscribe_all' });
  }, [connected, subscribeAll]);

  // 发送消息
  const send = useCallback((message: WsMessage) => {
    wsClient.send(message);
  }, []);

  return {
    connected,
    reconnecting,
    lastMessage,
    send,
  };
}
