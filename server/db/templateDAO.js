/**
 * 模板数据访问对象 (Template DAO)
 * 
 * 封装 templates 表的 CRUD
 */

const db = require('./index');
const { randomUUID } = require('crypto');

class TemplateDAO {

    /**
     * 创建模板
     * @param {object} data
     */
    create(data) {
        const now = Date.now();
        const id = data.id || randomUUID();

        const stmt = db.prepare(`
      INSERT INTO templates (
        id, name, description, source_video_url, video_parse, 
        beat_structure, duration_sec, tags, parse_version, 
        usage_count, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

        stmt.run(
            id,
            data.name,
            data.description || '',
            data.source_video_url || '',
            typeof data.video_parse === 'object' ? JSON.stringify(data.video_parse) : data.video_parse,
            typeof data.beat_structure === 'object' ? JSON.stringify(data.beat_structure) : (data.beat_structure || null),
            data.duration_sec || 0,
            Array.isArray(data.tags) ? JSON.stringify(data.tags) : (data.tags || '[]'),
            data.parse_version || 1,
            0, // usage_count
            data.is_active !== undefined ? (data.is_active ? 1 : 0) : 1,
            now,
            now
        );

        return this.getTemplate(id);
    }

    /**
     * 获取模板
     * @param {string} id
     */
    getTemplate(id) {
        const row = db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
        return row ? this._deserialize(row) : null;
    }

    /**
     * 获取所有活跃模板
     */
    getAllActive() {
        const rows = db.prepare('SELECT * FROM templates WHERE is_active = 1 ORDER BY created_at DESC').all();
        return rows.map(r => this._deserialize(r));
    }

    /**
     * 更新模板
     * @param {string} id
     * @param {object} changes
     */
    update(id, changes) {
        const allowed = [
            'name', 'description', 'source_video_url', 'video_parse',
            'beat_structure', 'duration_sec', 'tags', 'is_active', 'usage_count'
        ];

        const updates = [];
        const params = [];

        for (const [k, v] of Object.entries(changes)) {
            if (allowed.includes(k)) {
                updates.push(`${k} = ?`);
                params.push(
                    (typeof v === 'object' && v !== null && k !== 'usage_count') // usage_count is number
                        ? JSON.stringify(v)
                        : v
                );
            }
        }

        if (updates.length > 0) {
            updates.push('updated_at = ?');
            params.push(Date.now());
            params.push(id); // WHERE clause

            const sql = `UPDATE templates SET ${updates.join(', ')} WHERE id = ?`;
            db.prepare(sql).run(...params);
        }

        return this.getTemplate(id);
    }

    /**
     * 增加使用计数
     * @param {string} id
     */
    incrementUsage(id) {
        db.prepare('UPDATE templates SET usage_count = usage_count + 1 WHERE id = ?').run(id);
    }

    /**
     * 删除模板
     * @param {string} id
     */
    delete(id) {
        return db.prepare('DELETE FROM templates WHERE id = ?').run(id).changes > 0;
    }

    // ==================== Helpers ====================

    _deserialize(row) {
        return {
            ...row,
            video_parse: row.video_parse ? JSON.parse(row.video_parse) : null,
            beat_structure: row.beat_structure ? JSON.parse(row.beat_structure) : null,
            tags: row.tags ? JSON.parse(row.tags) : [],
            is_active: Boolean(row.is_active),
        };
    }
}

module.exports = new TemplateDAO();
