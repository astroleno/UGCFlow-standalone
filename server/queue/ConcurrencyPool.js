/**
 * 并发池控制器
 * 
 * 功能：
 * - 按任务类型独立管理并发数量
 * - 跟踪每个任务类型的运行中任务数
 * - 提供获取/释放并发槽位的接口
 * 
 * 任务类型：
 * - vlm: VLM 分析（商品分析/人物生成/打分）
 * - video: 视频生成（Yunwu/APIMart）
 * - image: 图片生成（九宫格/裁剪）
 * - export: 草稿导出（剪映草稿 + ZIP）
 */

class ConcurrencyPool {
  /**
   * @param {object} limits - 各任务类型的并发限制
   * @param {number} limits.vlm - VLM 并发数，默认 3
   * @param {number} limits.video - 视频并发数，默认 5
   * @param {number} limits.image - 图片并发数，默认 3
   * @param {number} limits.export - 导出并发数，默认 2
   */
  constructor(limits = {}) {
    this.limits = {
      vlm: limits.vlm || 3,
      video: limits.video || 5,
      image: limits.image || 3,
      export: limits.export || 2,
    };
    
    // 当前运行中的任务数（按类型）
    this.running = {
      vlm: 0,
      video: 0,
      image: 0,
      export: 0,
    };
    
    // 按项目统计运行中的任务数（用于公平调度）
    // { projectId: { vlm: 1, video: 2, ... } }
    this.projectRunning = new Map();
  }

  /**
   * 获取任务类型对应的并发限制
   * @param {string} taskType - 任务类型
   * @returns {number} 并发限制
   */
  getLimit(taskType) {
    return this.limits[taskType] || 0;
  }

  /**
   * 获取当前运行中的任务数
   * @param {string} taskType - 任务类型
   * @returns {number} 当前运行数
   */
  getRunning(taskType) {
    return this.running[taskType] || 0;
  }

  /**
   * 检查是否有可用槽位
   * @param {string} taskType - 任务类型
   * @returns {boolean} 是否有可用槽位
   */
  hasAvailableSlot(taskType) {
    return this.getRunning(taskType) < this.getLimit(taskType);
  }

  /**
   * 获取可用槽位数
   * @param {string} taskType - 任务类型
   * @returns {number} 可用槽位数
   */
  getAvailableSlots(taskType) {
    return Math.max(0, this.getLimit(taskType) - this.getRunning(taskType));
  }

  /**
   * 获取使用率（0-1）
   * @param {string} taskType - 任务类型
   * @returns {number} 使用率（0-1）
   */
  getUsageRate(taskType) {
    const limit = this.getLimit(taskType);
    if (limit === 0) return 0;
    return this.getRunning(taskType) / limit;
  }

  /**
   * 占用一个并发槽位
   * @param {string} taskType - 任务类型
   * @param {string} projectId - 项目ID（用于公平调度）
   * @returns {boolean} 是否成功占用
   */
  acquire(taskType, projectId) {
    if (!this.hasAvailableSlot(taskType)) {
      return false;
    }
    
    this.running[taskType]++;
    
    // 更新项目统计
    if (!this.projectRunning.has(projectId)) {
      this.projectRunning.set(projectId, { vlm: 0, video: 0, image: 0, export: 0 });
    }
    const projectStats = this.projectRunning.get(projectId);
    projectStats[taskType] = (projectStats[taskType] || 0) + 1;
    
    return true;
  }

  /**
   * 释放一个并发槽位
   * @param {string} taskType - 任务类型
   * @param {string} projectId - 项目ID
   */
  release(taskType, projectId) {
    if (this.running[taskType] > 0) {
      this.running[taskType]--;
    }
    
    // 更新项目统计
    if (this.projectRunning.has(projectId)) {
      const projectStats = this.projectRunning.get(projectId);
      if (projectStats[taskType] > 0) {
        projectStats[taskType]--;
      }
      // 如果项目没有运行中的任务了，清理统计
      const total = Object.values(projectStats).reduce((sum, count) => sum + count, 0);
      if (total === 0) {
        this.projectRunning.delete(projectId);
      }
    }
  }

  /**
   * 获取项目在当前任务类型中的运行数
   * @param {string} projectId - 项目ID
   * @param {string} taskType - 任务类型
   * @returns {number} 运行数
   */
  getProjectRunning(projectId, taskType) {
    const projectStats = this.projectRunning.get(projectId);
    return projectStats ? (projectStats[taskType] || 0) : 0;
  }

  /**
   * 获取项目在当前任务类型中的占比（0-1）
   * @param {string} projectId - 项目ID
   * @param {string} taskType - 任务类型
   * @returns {number} 占比（0-1）
   */
  getProjectRatio(projectId, taskType) {
    const limit = this.getLimit(taskType);
    if (limit === 0) return 0;
    return this.getProjectRunning(projectId, taskType) / limit;
  }

  /**
   * 获取所有任务类型的统计信息
   * @returns {object} 统计信息
   */
  getStats() {
    const stats = {};
    for (const taskType of ['vlm', 'video', 'image', 'export']) {
      stats[taskType] = {
        limit: this.getLimit(taskType),
        running: this.getRunning(taskType),
        available: this.getAvailableSlots(taskType),
        usageRate: this.getUsageRate(taskType),
      };
    }
    return stats;
  }

  /**
   * 重置所有统计（用于测试）
   */
  reset() {
    this.running = { vlm: 0, video: 0, image: 0, export: 0 };
    this.projectRunning.clear();
  }
}

module.exports = ConcurrencyPool;
