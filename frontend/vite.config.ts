/**
 * Vite 配置文件
 * 
 * 功能:
 *   - React 支持
 *   - API 代理 (开发时转发到后端服务器)
 *   - 路径别名 (@/)
 */

import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const rootDir = path.resolve(__dirname, '..');
    const env = loadEnv(mode, rootDir, '');
    // 优先读 data/.server-port（server 启动时写入实际端口），否则用 .env
    const portFile = path.join(rootDir, 'data', '.server-port');
    let apiPort = env.VITE_API_PORT || env.PORT || '3002';
    try {
      const fs = require('fs');
      if (fs.existsSync(portFile)) {
        const p = fs.readFileSync(portFile, 'utf-8').trim();
        if (p) apiPort = p;
      }
    } catch {
      // 忽略
    }
    
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        // API 代理配置：转发到后端，端口需与 .env 中 PORT 一致
        proxy: {
          '/api': {
            target: `http://localhost:${apiPort}`,
            changeOrigin: true,
          },
          '/ws': {
            target: `ws://localhost:${apiPort}`,
            ws: true,
          },
        },
      },
      plugins: [react()],
      // 注意: GEMINI_API_KEY 未使用，所有 API 调用都通过后端代理
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
