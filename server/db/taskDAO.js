/**
 * 任务数据访问对象 (Task DAO)
 *
 * 封装 tasks、task_events 的 CRUD
 */

const db = require('./index');

class TaskDAO {

    /**
     * 创建任务
     * @param {object} taskData
     */
    create(taskData) {
        const now = Date.now();
        const columns = [
            'id', 'project_id', 'type', 'status', 'provider', 'params',
            'priority', 'max_retries', 'retry_count', 'progress',
            'created_at', 'updated_at'
        ];

        // 过滤 undefined/null 并准备插入
        const values = [
            taskData.id,
            taskData.project_id,
            taskData.type,
            taskData.status || 'pending',
            taskData.provider || null,
            taskData.params ? JSON.stringify(taskData.params) : null,
            taskData.priority || 5,
            taskData.max_retries || 3,
            taskData.retry_count || 0,
            taskData.progress || 0,
            now,
            now
        ];

        const placeholders = values.map(() => '?').join(',');
        const sql = `INSERT INTO tasks (${columns.join(',')}) VALUES (${placeholders})`;

        db.prepare(sql).run(...values);
        return this.findById(taskData.id);
    }

    /**
     * 查找任务
     * @param {string} id
     */
    findById(id) {
        const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
        return row ? this._deserialize(row) : null;
    }

    /**
     * 更新任务
     * @param {string} id
     * @param {object} updates
     */
    update(id, updates) {
        const allowed = [
            'status', 'result', 'error', 'progress', 'retry_count',
            'started_at', 'completed_at'
        ];

        const sets = [];
        const values = [];

        for (const [key, value] of Object.entries(updates)) {
            if (allowed.includes(key)) {
                sets.push(`${key} = ?`);
                values.push(
                    (typeof value === 'object' && value !== null) ? JSON.stringify(value) : value
                );
            }
        }

        if (sets.length === 0) return this.findById(id);

        sets.push('updated_at = ?');
        values.push(Date.now());
        values.push(id); // for WHERE

        const sql = `UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`;
        db.prepare(sql).run(...values);

        return this.findById(id);
    }

    /**
     * 按项目查找任务
     * @param {string|null} projectId - 如果为 null，则查找所有项目的任务（配合 filters）
     * @param {object} filters
     */
    findByProject(projectId, filters = {}) {
        let sql = 'SELECT * FROM tasks WHERE 1=1';
        const values = [];

        if (projectId) {
            sql += ' AND project_id = ?';
            values.push(projectId);
        }

        if (filters.status) {
            sql += ' AND status = ?';
            values.push(filters.status);
        }

        if (filters.type) {
            sql += ' AND type = ?';
            values.push(filters.type);
        }

        sql += ' ORDER BY created_at ASC';

        const rows = db.prepare(sql).all(...values);
        return rows.map(r => this._deserialize(r));
    }

    /**
     * 查找僵尸任务（运行中且超时未更新）
     * @param {number} timeout - 超时阈值（毫秒）
     */
    findStalled(timeout) {
        const threshold = Date.now() - timeout;
        const sql = 'SELECT * FROM tasks WHERE status = ? AND updated_at < ?';
        const rows = db.prepare(sql).all('running', threshold);
        return rows.map(r => this._deserialize(r));
    }

    /**
     * 查找特定状态的任务（用于恢复）
     * @param {string} status
     * @param {string[]} types
     */
    findByStatusAndTypes(status, types) {
        if (!types || types.length === 0) return [];
        const placeholders = types.map(() => '?').join(',');
        const sql = `SELECT * FROM tasks WHERE status = ? AND type IN (${placeholders})`;
        const rows = db.prepare(sql).all(status, ...types);
        return rows.map(r => this._deserialize(r));
    }

    // ==================== Helpers ====================

    _deserialize(row) {
        return {
            ...row,
            params: row.params ? JSON.parse(row.params) : null,
            result: row.result ? JSON.parse(row.result) : null,
            data: row.data ? JSON.parse(row.data) : null, // task_events might need this but this is tasks table
        };
    }
}

module.exports = new TaskDAO();
