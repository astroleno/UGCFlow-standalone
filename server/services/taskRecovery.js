/**
 * 任务恢复服务
 * 
 * 负责在服务器启动时检查异常退出的任务，并进行恢复或标记失败
 */
const taskDAO = require('../db/taskDAO');

class TaskRecoveryService {
    /**
     * 恢复未完成的任务
     * @returns {Promise<{videoTasks: number, imageJobs: number}>}
     */
    async recover() {
        console.log('[TaskRecovery] 开始检查未完成任务...');
        const result = {
            videoTasks: 0,
            imageJobs: 0
        };

        // 1. 查找所有处于 'running' 状态的任务
        // 这些任务在服务器关闭/崩溃前正在运行，但在重启后实际上已中断

        // 视频和 VLM 任务：重置为 pending，使其重新入队
        const videoTypes = ['video', 'vlm', 'export'];
        const runningVideos = taskDAO.findByStatusAndTypes('running', videoTypes);

        for (const task of runningVideos) {
            console.log(`[TaskRecovery] 恢复视频类任务: ${task.id} (${task.type}) -> pending`);
            taskDAO.update(task.id, {
                status: 'pending',
                error: 'System restart recovery - task reset to pending',
                updated_at: Date.now()
            });
            result.videoTasks++;
        }

        // 图片任务：标记为 interrupted (或 failed)
        // 图片生成通常较快且非原子性，重试可能不如直接报错让用户重试（根据日志提示逻辑）
        // 日志提示：'个图片任务标记为 interrupted'
        // 但数据库 status 列没有 'interrupted' 枚举限制吗？migration 中是 TEXT，无 check约束，应该可以。
        // 不过 TaskQueue 里好像没处理 'interrupted'，failed 比较稳妥。
        // 但为了匹配日志消息，我们先看看 index.js 里的日志。
        // index.js: `${result.imageJobs} 个图片任务标记为 interrupted`
        // 我们将状态改为 'failed'，但在 error 信息里写 'Interrupted by system restart'

        const imageTypes = ['image'];
        const runningImages = taskDAO.findByStatusAndTypes('running', imageTypes);

        for (const task of runningImages) {
            console.log(`[TaskRecovery] 标记图片任务中断: ${task.id} (${task.type}) -> failed`);
            taskDAO.update(task.id, {
                status: 'failed',
                error: 'Interrupted by system restart',
                updated_at: Date.now()
            });
            result.imageJobs++;
        }

        return result;
    }
}

module.exports = new TaskRecoveryService();
