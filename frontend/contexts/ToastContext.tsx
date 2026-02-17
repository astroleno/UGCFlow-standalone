/**
 * Toast 通知 Context
 *
 * 功能：
 * - 全局 toast 消息展示（固定右上角，3 秒后自动消失）
 * - 用于请求完成后的跨步骤通知，用户切换页面也能看到
 *
 * 使用：在组件内 useToast() 获取 toast 函数，调用 toast("消息") 即可
 */

import React, { createContext, useContext, useState, useCallback, useRef } from 'react';

interface ToastContextValue {
  toast: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/** 单条 toast 项 */
interface ToastItem {
  id: number;
  message: string;
}

const TOAST_DURATION = 3000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(0);

  const toast = useCallback((message: string) => {
    const id = nextIdRef.current++;
    setItems((prev) => [...prev, { id, message }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((i) => i.id !== id));
    }, TOAST_DURATION);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {/* Toast 容器：固定右上角 */}
      <div
        className="fixed top-24 right-6 z-[100] flex flex-col gap-2 pointer-events-none"
        style={{ boxSizing: 'border-box' }}
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className="px-4 py-3 rounded-lg bg-background border border-border shadow-lg text-sm font-medium text-foreground"
            style={{ boxSizing: 'border-box' }}
          >
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
