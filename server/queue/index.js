/**
 * 任务队列入口
 * 
 * 初始化 TaskQueue 实例并导出
 */

const TaskQueue = require('./TaskQueue');
const config = require('../config');

// 初始化队列配置
const queueOptions = {
    // 并发控制
    concurrency: {
        vlm: 5,        // VLM 解析（API 调用，并发可稍高）
        video: 2,      // 视频生成（资源密集）
        image: 5,      // 图片生成（API 或轻量处理）
        export: 2,     // 导出（IO 密集）
    },

    // 重试配置
    maxRetries: 3,
    retryDelay: 5000,

    // 僵尸任务检测
    stalledTimeout: 10 * 60 * 1000, // 10分钟
    stalledCheckInterval: 60 * 1000, // 1分钟
};

// 创建单例
const taskQueue = new TaskQueue(queueOptions);

module.exports = taskQueue;
