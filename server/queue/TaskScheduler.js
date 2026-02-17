/**
 * 任务调度器
 * 
 * 功能：
 * - 公平调度（Round-Robin + 项目配额）
 * - 优先级排序（0-9，0最高）
 * - 僵尸任务检测和恢复
 * 
 * 调度算法：
 * 1. 按优先级分桶（优先级 0 的任务先执行）
 * 2. 同优先级内按项目 Round-Robin（轮流从每个项目取 1 个任务）
 * 3. 检查项目配额（单项目最多占并发池的 50%）
 * 4. 如果项目已达配额上限，跳过该项目，选择下一个项目
 */

const taskDAO = require('../db/taskDAO');
const ConcurrencyPool = require('./ConcurrencyPool');

class TaskScheduler {
  /**
   * @param {ConcurrencyPool} concurrencyPool - 并发池实例
   * @param {object} options - 配置选项
   * @param {number} options.projectMaxRatio - 单项目最大占比，默认 0.5（50%）
   * @param {number} options.stalledTimeout - 僵尸任务超时时间（毫秒），默认 10 分钟
   * @param {number} options.stalledCheckInterval - 僵尸检测间隔（毫秒），默认 60 秒
   */
  constructor(concurrencyPool, options = {}) {
    this.pool = concurrencyPool;
    this.projectMaxRatio = options.projectMaxRatio || 0.5;
    this.stalledTimeout = options.stalledTimeout || 10 * 60 * 1000; // 10 分钟
    this.stalledCheckInterval = options.stalledCheckInterval || 60 * 1000; // 60 秒
    
    // 项目轮询指针（用于 Round-Robin）
    // { taskType: { projectId: lastIndex } }
    this.projectPointers = {
      vlm: new Map(),
      video: new Map(),
      image: new Map(),
      export: new Map(),
    };
    
    // 启动僵尸任务检测器
    this._startStalledChecker();
  }

  /**
   * 从待执行任务中选择下一个任务（公平调度）
   * 
   * @param {string} taskType - 任务类型
   * @param {object[]} pendingTasks - 待执行任务列表（已按优先级排序）
   * @returns {object|null} 选中的任务，如果没有可用任务则返回 null
   */
  selectNextTask(taskType, pendingTasks) {
    if (!pendingTasks || pendingTasks.length === 0) {
      return null;
    }

    // 1. 按优先级分桶
    const buckets = this._groupByPriority(pendingTasks);
    
    // 2. 从高优先级到低优先级遍历
    for (const priority of Object.keys(buckets).sort((a, b) => Number(a) - Number(b))) {
      const tasks = buckets[priority];
      
      // 3. 按项目分组
      const projectGroups = this._groupByProject(tasks);
      const projectIds = Array.from(projectGroups.keys());
      
      if (projectIds.length === 0) continue;
      
      // 4. Round-Robin：从上次位置开始，轮流选择每个项目的任务
      const pointer = this.projectPointers[taskType];
      let startIndex = 0;
      
      // 获取上次的指针位置（如果有）
      if (pointer.size > 0) {
        // 找到上次选择的项目在列表中的位置
        const lastProjectId = Array.from(pointer.keys())[pointer.size - 1];
        const lastIndex = projectIds.indexOf(lastProjectId);
        startIndex = lastIndex >= 0 ? (lastIndex + 1) % projectIds.length : 0;
      }
      
      // 5. 从 startIndex 开始轮询，找到第一个符合配额要求的任务
      for (let i = 0; i < projectIds.length; i++) {
        const index = (startIndex + i) % projectIds.length;
        const projectId = projectIds[index];
        const projectTasks = projectGroups.get(projectId);
        
        if (projectTasks.length === 0) continue;
        
        // 检查项目配额
        const projectRatio = this.pool.getProjectRatio(projectId, taskType);
        if (projectRatio >= this.projectMaxRatio) {
          // 项目已达配额上限，跳过
          continue;
        }
        
        // 检查是否有可用槽位
        if (!this.pool.hasAvailableSlot(taskType)) {
          return null;
        }
        
        // 选中第一个任务
        const selectedTask = projectTasks[0];
        
        // 更新指针
        pointer.set(projectId, index);
        
        return selectedTask;
      }
    }
    
    return null;
  }

  /**
   * 按优先级分组任务
   * @param {object[]} tasks - 任务列表
   * @returns {object} { priority: [tasks] }
   */
  _groupByPriority(tasks) {
    const buckets = {};
    for (const task of tasks) {
      const priority = task.priority || 5;
      if (!buckets[priority]) {
        buckets[priority] = [];
      }
      buckets[priority].push(task);
    }
    return buckets;
  }

  /**
   * 按项目分组任务
   * @param {object[]} tasks - 任务列表
   * @returns {Map<string, object[]>} { projectId: [tasks] }
   */
  _groupByProject(tasks) {
    const groups = new Map();
    for (const task of tasks) {
      const projectId = task.project_id;
      if (!groups.has(projectId)) {
        groups.set(projectId, []);
      }
      groups.get(projectId).push(task);
    }
    return groups;
  }

  /**
   * 启动僵尸任务检测器
   * 
   * 定时扫描所有 status=running 的任务：
   * - 检查 updatedAt 是否超过 stalledTimeout
   * - 超时任务判定为 stalled
   * - retry_count < maxRetries → 重新入队
   * - retry_count >= maxRetries → 标记 failed
   * 
   * 特殊规则：
   * - 视频生成任务的超时时间延长 50%（外部 API 本身较慢）
   */
  _startStalledChecker() {
    this._stalledTimer = setInterval(() => {
      this._checkStalledTasks();
    }, this.stalledCheckInterval);
  }

  /**
   * 检查僵尸任务
   */
  async _checkStalledTasks() {
    try {
      // 查询所有 running 状态且超时的任务
      const stalledTasks = taskDAO.findStalled(this.stalledTimeout);
      
      if (stalledTasks.length === 0) {
        return;
      }
      
      console.log(`[TaskScheduler] 发现 ${stalledTasks.length} 个僵尸任务`);
      
      for (const task of stalledTasks) {
        const stalledFor = Date.now() - task.updated_at;
        const timeout = task.type === 'video' 
          ? this.stalledTimeout * 1.5  // 视频任务超时时间延长 50%
          : this.stalledTimeout;
        
        // 如果任务超时
        if (stalledFor >= timeout) {
          console.log(`[TaskScheduler] 僵尸任务: ${task.id} (${task.type}), 超时 ${Math.round(stalledFor / 1000)}s`);
          
          // 检查重试次数
          if (task.retry_count < task.max_retries) {
            // 重新入队
            taskDAO.update(task.id, {
              status: 'pending',
              retry_count: task.retry_count + 1,
              error: `任务超时（${Math.round(stalledFor / 1000)}秒无心跳），正在重试`,
            });
            
            console.log(`[TaskScheduler] ✅ 任务 ${task.id} 重新入队（重试 ${task.retry_count + 1}/${task.max_retries}）`);
            
            // 触发事件（由 TaskQueue 监听）
            if (this.onStalled) {
              this.onStalled({
                taskId: task.id,
                projectId: task.project_id,
                taskType: task.type,
                stalledFor,
                retryCount: task.retry_count + 1,
              });
            }
          } else {
            // 标记失败
            taskDAO.update(task.id, {
              status: 'failed',
              error: `任务超时（${Math.round(stalledFor / 1000)}秒无心跳），已达到最大重试次数`,
            });
            
            console.log(`[TaskScheduler] ❌ 任务 ${task.id} 标记为失败（已达最大重试次数）`);
            
            // 触发事件
            if (this.onFailed) {
              this.onFailed({
                taskId: task.id,
                projectId: task.project_id,
                taskType: task.type,
                error: 'Task stalled (no heartbeat)',
              });
            }
          }
        }
      }
    } catch (error) {
      console.error('[TaskScheduler] 僵尸任务检测失败:', error);
    }
  }

  /**
   * 停止僵尸检测器（优雅关闭时调用）
   */
  stop() {
    if (this._stalledTimer) {
      clearInterval(this._stalledTimer);
      this._stalledTimer = null;
    }
  }

  /**
   * 设置事件回调（由 TaskQueue 调用）
   * @param {string} event - 事件名称
   * @param {function} callback - 回调函数
   */
  on(event, callback) {
    if (event === 'stalled') {
      this.onStalled = callback;
    } else if (event === 'failed') {
      this.onFailed = callback;
    }
  }
}

module.exports = TaskScheduler;
