/**
 * 轻量级任务队列引擎
 * 
 * 特性：
 * - 优先级排序（0-9，0最高）
 * - 并发控制（按任务类型独立限制）
 * - 自动重试（指数退避）
 * - 状态持久化（SQLite）
 * - 事件驱动（EventEmitter）
 * - 公平调度（跨项目均衡）
 * 
 * 事件：
 * - 'task:created' - 任务创建
 * - 'task:started' - 任务开始执行
 * - 'task:progress' - 任务进度更新
 * - 'task:completed' - 任务完成
 * - 'task:failed' - 任务失败
 * - 'task:retrying' - 任务重试
 * - 'task:stalled' - 僵尸任务检测
 * 
 * 遵循原则：
 * - 原则 1：Single Source of Truth（DB 是 Source of Truth）
 * - 原则 2：僵尸任务检测（超时自动重试/失败）
 */

const EventEmitter = require('events');
const { v4: uuidv4 } = require('uuid');
const taskDAO = require('../db/taskDAO');
const ConcurrencyPool = require('./ConcurrencyPool');
const TaskScheduler = require('./TaskScheduler');

class TaskQueue extends EventEmitter {
  /**
   * @param {object} options - 配置选项
   * @param {object} options.concurrency - 并发限制
   * @param {number} options.maxRetries - 最大重试次数，默认 3
   * @param {number} options.retryDelay - 基础重试延迟（毫秒），默认 5000
   * @param {number} options.projectMaxRatio - 单项目最大占比，默认 0.5
   * @param {number} options.stalledTimeout - 僵尸任务超时时间（毫秒），默认 10 分钟
   * @param {number} options.stalledCheckInterval - 僵尸检测间隔（毫秒），默认 60 秒
   */
  constructor(options = {}) {
    super();
    
    // 并发控制
    this.pool = new ConcurrencyPool(options.concurrency || {});
    
    // 调度器
    this.scheduler = new TaskScheduler(this.pool, {
      projectMaxRatio: options.projectMaxRatio || 0.5,
      stalledTimeout: options.stalledTimeout || 10 * 60 * 1000,
      stalledCheckInterval: options.stalledCheckInterval || 60 * 1000,
    });
    
    // 配置
    this.maxRetries = options.maxRetries || 3;
    this.retryDelay = options.retryDelay || 5000;
    
    // Worker 注册表 { taskType: workerFunction }
    this.workers = new Map();
    
    // 运行中的任务 { taskId: { task, resolve, reject } }
    this.runningTasks = new Map();
    
    // 调度循环定时器
    this._scheduleTimer = null;
    this._isScheduling = false;
    
    // 监听调度器的僵尸任务事件
    this.scheduler.on('stalled', (data) => {
      this.emit('task:stalled', data);
    });
    
    this.scheduler.on('failed', (data) => {
      this.emit('task:failed', data);
    });
    
    // 启动调度循环
    this._startScheduling();
  }

  /**
   * 注册 Worker
   * @param {string} taskType - 任务类型
   * @param {function} worker - Worker 函数
   */
  registerWorker(taskType, worker) {
    this.workers.set(taskType, worker);
    console.log(`[TaskQueue] 注册 Worker: ${taskType}`);
  }

  /**
   * 提交任务
   * 
   * 写入顺序遵循原则 1：先写 DB → 再更新内存 → 触发事件
   * 
   * @param {object} taskDef - 任务定义
   * @param {string} taskDef.projectId - 所属项目
   * @param {string} taskDef.type - 任务类型: 'video' | 'image' | 'vlm' | 'export'
   * @param {number} [taskDef.priority] - 优先级 0-9，默认 5
   * @param {object} taskDef.params - 任务参数
   * @param {string} [taskDef.provider] - 提供者: 'yunwu' | 'apimart' | 'gemini'
   * @param {number} [taskDef.maxRetries] - 最大重试次数，默认使用全局配置
   * @returns {Promise<string>} taskId
   */
  async submit(taskDef) {
    const {
      projectId,
      type,
      priority = 5,
      params,
      provider = null,
      maxRetries = this.maxRetries,
    } = taskDef;
    
    if (!projectId || !type || !params) {
      throw new Error('缺少必需参数: projectId, type, params');
    }
    
    if (!this.workers.has(type)) {
      throw new Error(`未注册 Worker: ${type}`);
    }
    
    // 生成任务ID
    const taskId = uuidv4();
    
    // 1. 先写 DB（Single Source of Truth）
    const task = taskDAO.create({
      id: taskId,
      project_id: projectId,
      type,
      status: 'pending',
      provider,
      params,
      priority,
      max_retries: maxRetries,
      retry_count: 0,
      progress: 0,
    });
    
    console.log(`[TaskQueue] 提交任务: ${taskId} (${type}, 项目: ${projectId}, 优先级: ${priority})`);
    
    // 2. 触发事件
    this.emit('task:created', {
      taskId,
      projectId,
      taskType: type,
      priority,
    });
    
    // 3. 触发调度（异步，不阻塞）
    setImmediate(() => {
      this._schedule();
    });
    
    return taskId;
  }

  /**
   * 取消任务
   * @param {string} taskId - 任务ID
   * @returns {Promise<boolean>} 是否成功取消
   */
  async cancel(taskId) {
    const task = taskDAO.findById(taskId);
    if (!task) {
      return false;
    }
    
    // 如果任务正在运行，标记为取消中
    if (task.status === 'running') {
      taskDAO.update(taskId, {
        status: 'cancelled',
        error: '任务已取消',
      });
      
      // 释放并发槽位
      this.pool.release(task.type, task.project_id);
      
      // 从运行中任务列表移除
      if (this.runningTasks.has(taskId)) {
        const { reject } = this.runningTasks.get(taskId);
        this.runningTasks.delete(taskId);
        reject(new Error('任务已取消'));
      }
      
      this.emit('task:cancelled', {
        taskId,
        projectId: task.project_id,
        taskType: task.type,
      });
      
      return true;
    }
    
    // 如果任务还在等待，直接标记为取消
    if (task.status === 'pending') {
      taskDAO.update(taskId, {
        status: 'cancelled',
        error: '任务已取消',
      });
      
      this.emit('task:cancelled', {
        taskId,
        projectId: task.project_id,
        taskType: task.type,
      });
      
      return true;
    }
    
    return false;
  }

  /**
   * 启动调度循环
   * 每 100ms 检查一次是否有待执行的任务
   */
  _startScheduling() {
    if (this._scheduleTimer) {
      return;
    }
    
    this._scheduleTimer = setInterval(() => {
      this._schedule();
    }, 100); // 100ms 调度一次
  }

  /**
   * 停止调度循环（优雅关闭时调用）
   */
  stop() {
    if (this._scheduleTimer) {
      clearInterval(this._scheduleTimer);
      this._scheduleTimer = null;
    }
    
    if (this.scheduler) {
      this.scheduler.stop();
    }
  }

  /**
   * 调度任务（从待执行队列中选择任务并执行）
   */
  async _schedule() {
    // 防止并发调度
    if (this._isScheduling) {
      return;
    }
    
    this._isScheduling = true;
    
    try {
      // 遍历所有任务类型
      for (const taskType of ['vlm', 'video', 'image', 'export']) {
        // 检查是否有可用槽位
        if (!this.pool.hasAvailableSlot(taskType)) {
          continue;
        }
        
        // 查询待执行任务（按优先级排序）
        const pendingTasks = taskDAO.findByProject(null, {
          status: 'pending',
          type: taskType,
        });
        
        if (pendingTasks.length === 0) {
          continue;
        }
        
        // 按优先级排序（0 最高）
        pendingTasks.sort((a, b) => (a.priority || 5) - (b.priority || 5));
        
        // 使用调度器选择下一个任务（公平调度）
        const selectedTask = this.scheduler.selectNextTask(taskType, pendingTasks);
        
        if (!selectedTask) {
          continue;
        }
        
        // 占用并发槽位
        if (!this.pool.acquire(taskType, selectedTask.project_id)) {
          continue;
        }
        
        // 执行任务
        this._executeTask(selectedTask);
      }
    } catch (error) {
      console.error('[TaskQueue] 调度失败:', error);
    } finally {
      this._isScheduling = false;
    }
  }

  /**
   * 执行任务
   * @param {object} task - 任务对象
   */
  async _executeTask(task) {
    const { id: taskId, type, project_id: projectId, params, retry_count: retryCount } = task;
    
    // 更新状态为 running
    taskDAO.update(taskId, {
      status: 'running',
      started_at: Date.now(),
    });
    
    // 触发事件
    this.emit('task:started', {
      taskId,
      projectId,
      taskType: type,
    });
    
    // 获取 Worker
    const worker = this.workers.get(type);
    if (!worker) {
      console.error(`[TaskQueue] Worker 未注册: ${type}`);
      this._handleTaskFailure(taskId, projectId, type, new Error(`Worker 未注册: ${type}`));
      return;
    }
    
    // 创建 Promise 用于跟踪任务执行
    const taskPromise = new Promise((resolve, reject) => {
      this.runningTasks.set(taskId, { task, resolve, reject });
    });
    
    // 执行 Worker（异步，不阻塞）
    (async () => {
      try {
        // 进度回调函数
        const progressCallback = (progress, message) => {
          // 更新进度（同时更新 updatedAt 作为心跳）
          taskDAO.update(taskId, {
            progress: Math.max(0, Math.min(100, progress)),
            updated_at: Date.now(), // 心跳
          });
          
          // 触发事件
          this.emit('task:progress', {
            taskId,
            projectId,
            taskType: type,
            progress,
            message,
          });
        };
        
        // 执行 Worker
        const result = await worker(params, progressCallback);
        
        // 任务完成
        taskDAO.update(taskId, {
          status: 'completed',
          result,
          progress: 100,
          completed_at: Date.now(),
          updated_at: Date.now(),
        });
        
        // 释放并发槽位
        this.pool.release(type, projectId);
        
        // 从运行中任务列表移除
        if (this.runningTasks.has(taskId)) {
          const { resolve } = this.runningTasks.get(taskId);
          this.runningTasks.delete(taskId);
          resolve(result);
        }
        
        // 触发事件
        this.emit('task:completed', {
          taskId,
          projectId,
          taskType: type,
          result,
        });
        
        console.log(`[TaskQueue] ✅ 任务完成: ${taskId} (${type})`);
      } catch (error) {
        this._handleTaskFailure(taskId, projectId, type, error, retryCount);
      }
    })();
  }

  /**
   * 处理任务失败
   * @param {string} taskId - 任务ID
   * @param {string} projectId - 项目ID
   * @param {string} taskType - 任务类型
   * @param {Error} error - 错误对象
   * @param {number} retryCount - 当前重试次数
   */
  async _handleTaskFailure(taskId, projectId, taskType, error, retryCount = 0) {
    const task = taskDAO.findById(taskId);
    if (!task) {
      return;
    }
    
    const maxRetries = task.max_retries || this.maxRetries;
    
    // 释放并发槽位
    this.pool.release(taskType, projectId);
    
    // 从运行中任务列表移除
    if (this.runningTasks.has(taskId)) {
      const { reject } = this.runningTasks.get(taskId);
      this.runningTasks.delete(taskId);
      reject(error);
    }
    
    // 检查是否需要重试
    if (retryCount < maxRetries) {
      // 计算重试延迟（指数退避）
      const delay = this.retryDelay * Math.pow(2, retryCount);
      
      console.log(`[TaskQueue] ⚠️ 任务失败，${delay}ms 后重试: ${taskId} (${taskType}, 重试 ${retryCount + 1}/${maxRetries})`);
      
      // 更新任务状态
      taskDAO.update(taskId, {
        status: 'pending',
        retry_count: retryCount + 1,
        error: error.message,
        updated_at: Date.now(),
      });
      
      // 触发事件
      this.emit('task:retrying', {
        taskId,
        projectId,
        taskType,
        retryCount: retryCount + 1,
        maxRetries,
        delay,
        error: error.message,
      });
      
      // 延迟后重新入队
      setTimeout(() => {
        this._schedule();
      }, delay);
    } else {
      // 达到最大重试次数，标记为失败
      console.log(`[TaskQueue] ❌ 任务失败（已达最大重试次数）: ${taskId} (${taskType})`);
      
      taskDAO.update(taskId, {
        status: 'failed',
        error: error.message,
        updated_at: Date.now(),
      });
      
      // 触发事件
      this.emit('task:failed', {
        taskId,
        projectId,
        taskType,
        error: error.message,
        retryCount,
      });
    }
  }

  /**
   * 获取队列状态快照
   * @returns {object} 状态统计
   */
  getStats() {
    // 查询各状态的任务数
    const allTasks = taskDAO.findByProject(null, {});
    
    const stats = {
      pending: 0,
      running: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
      byType: {
        vlm: { pending: 0, running: 0, completed: 0, failed: 0 },
        video: { pending: 0, running: 0, completed: 0, failed: 0 },
        image: { pending: 0, running: 0, completed: 0, failed: 0 },
        export: { pending: 0, running: 0, completed: 0, failed: 0 },
      },
      concurrency: this.pool.getStats(),
    };
    
    for (const task of allTasks) {
      const status = task.status;
      const type = task.type;
      
      if (stats[status] !== undefined) {
        stats[status]++;
      }
      
      if (stats.byType[type] && stats.byType[type][status] !== undefined) {
        stats.byType[type][status]++;
      }
    }
    
    return stats;
  }

  /**
   * 根据项目ID查找任务（用于查询）
   * @param {string} projectId - 项目ID
   * @param {object} filters - 筛选条件
   * @returns {object[]} 任务列表
   */
  getTasksByProject(projectId, filters = {}) {
    return taskDAO.findByProject(projectId, filters);
  }

  /**
   * 根据任务ID查找任务（用于查询）
   * @param {string} taskId - 任务ID
   * @returns {object|null} 任务对象
   */
  getTask(taskId) {
    return taskDAO.findById(taskId);
  }
}

module.exports = TaskQueue;
