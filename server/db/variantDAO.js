/**
 * 变体数据访问对象 (Variant DAO)
 *
 * v2 架构：variants 挂 project_id，复用 projects 表存 fission_config
 * 封装 variants、variant_outputs 的 CRUD
 * 支持幂等启动、COUNT 校正、僵尸变体恢复
 */

const { randomUUID } = require('crypto');
const db = require('./index');

/** 僵尸变体超时阈值（毫秒），默认 30 分钟 */
const ZOMBIE_TIMEOUT_MS = 30 * 60 * 1000;

class VariantDAO {
  // ==================== Project 裂变字段 ====================

  /** 更新项目的裂变相关字段 */
  updateProjectFission(projectId, changes) {
    const allowed = ['fission_config', 'total_variants', 'completed_variants', 'pipeline_status', 'evaluation_selection', 'tier_config', 'filter_state'];
    const updates = [];
    const params = [];
    for (const [k, v] of Object.entries(changes)) {
      if (allowed.includes(k)) {
        updates.push(`${k} = ?`);
        params.push(
          typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date)
            ? JSON.stringify(v)
            : v
        );
      }
    }
    if (updates.length === 0) return;
    updates.push('updated_at = ?');
    params.push(Date.now(), projectId);
    db.prepare(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }

  /** 乐观锁：仅当 pipeline_status 为 NULL 或 'evaluated' 时更新为 running（评估后用户点击「下一步」可启动） */
  tryStartPipeline(projectId) {
    const now = Date.now();
    const stmt = db.prepare(`
      UPDATE projects SET pipeline_status = 'running', updated_at = ? WHERE id = ? AND (pipeline_status IS NULL OR pipeline_status = 'evaluated')
    `);
    const result = stmt.run(now, projectId);
    return result.changes > 0;
  }

  /** 校正 completed_variants 为实际 COUNT(*) */
  correctCompletedCount(projectId) {
    const { count } = db.prepare(
      'SELECT COUNT(*) as count FROM variants WHERE project_id = ? AND status = ?'
    ).get(projectId, 'completed');
    this.updateProjectFission(projectId, { completed_variants: count });
    return count;
  }

  // ==================== Variant ====================

  createVariant(projectId, data) {
    const now = Date.now();
    const id = data.id || randomUUID();
    const stmt = db.prepare(`
      INSERT INTO variants (
        id, project_id, target_audience, scene, tone, tone_detail, template_id, duration_target, platform, region,
        status, strategy_brief, storyboard, sd2_prompt, ai_score, ai_score_detail, error,
        created_at, started_at, completed_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      id,
      projectId,
      data.target_audience || '',
      data.scene ?? '',
      data.tone ?? '',
      data.tone_detail ?? '',
      data.template_id ?? '',
      data.duration_target ?? 0,
      data.platform ?? '',
      data.region ?? '',
      data.status || 'pending',
      data.strategy_brief ? JSON.stringify(data.strategy_brief) : null,
      data.storyboard ? JSON.stringify(data.storyboard) : null,
      data.sd2_prompt || null,
      data.ai_score ?? null,
      data.ai_score_detail ? JSON.stringify(data.ai_score_detail) : null,
      data.error || null,
      now,
      data.started_at || null,
      data.completed_at || null,
      now
    );
    return this.getVariant(id);
  }

  createVariants(projectId, dataArray) {
    const created = [];
    for (const d of dataArray) {
      created.push(this.createVariant(projectId, d));
    }
    return created;
  }

  getVariant(id) {
    const row = db.prepare('SELECT * FROM variants WHERE id = ?').get(id);
    return row ? this._deserializeVariant(row) : null;
  }

  getVariantsByProject(projectId) {
    const rows = db.prepare('SELECT * FROM variants WHERE project_id = ? ORDER BY created_at ASC').all(projectId);
    return rows.map((r) => this._deserializeVariant(r));
  }

  updateVariant(id, changes) {
    const allowed = [
      'status', 'strategy_brief', 'storyboard', 'sd2_prompt',
      'ai_score', 'ai_score_detail', 'error', 'started_at', 'completed_at',
    ];
    const updates = [];
    const params = [];
    for (const [k, v] of Object.entries(changes)) {
      if (allowed.includes(k)) {
        updates.push(`${k} = ?`);
        params.push(
          typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date)
            ? JSON.stringify(v)
            : v
        );
      }
    }
    if (updates.length === 0) return this.getVariant(id);
    updates.push('updated_at = ?');
    params.push(Date.now(), id);
    db.prepare(`UPDATE variants SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    return this.getVariant(id);
  }

  deleteVariant(id) {
    const stmt = db.prepare('DELETE FROM variants WHERE id = ?');
    return stmt.run(id).changes > 0;
  }

  deleteVariantsByProject(projectId) {
    const stmt = db.prepare('DELETE FROM variants WHERE project_id = ?');
    return stmt.run(projectId);
  }

  /** 查找僵尸变体：status=running 且 updated_at 超过阈值 */
  findZombieVariants(timeoutMs = ZOMBIE_TIMEOUT_MS) {
    const threshold = Date.now() - timeoutMs;
    const rows = db.prepare(`
      SELECT * FROM variants WHERE status = 'running' AND updated_at < ?
    `).all(threshold);
    return rows.map((r) => this._deserializeVariant(r));
  }

  /** 恢复僵尸变体：重置为 failed，并校正父 project 计数 */
  recoverZombieVariants(timeoutMs = ZOMBIE_TIMEOUT_MS) {
    const zombies = this.findZombieVariants(timeoutMs);
    if (zombies.length === 0) return { recovered: 0, projectIds: [] };
    const projectIds = new Set();
    for (const v of zombies) {
      this.updateVariant(v.id, {
        status: 'failed',
        error: (v.error || '') + ' [System crash/timeout recovery]',
      });
      projectIds.add(v.project_id);
    }
    for (const pid of projectIds) {
      this.correctCompletedCount(pid);
      const all = this.getVariantsByProject(pid);
      const done = all.filter((x) => x.status === 'completed' || x.status === 'failed');
      if (done.length === all.length) {
        this.updateProjectFission(pid, { pipeline_status: 'completed' });
      }
    }
    return { recovered: zombies.length, projectIds: [...projectIds] };
  }

  // ==================== VariantOutput ====================

  saveVariantOutput(variantId, stepType, content) {
    const existing = db.prepare(
      'SELECT MAX(version) as maxVer FROM variant_outputs WHERE variant_id = ? AND step_type = ?'
    ).get(variantId, stepType);
    const version = (existing?.maxVer ?? 0) + 1;
    const id = randomUUID();
    const now = Date.now();
    db.prepare(`
      INSERT INTO variant_outputs (id, variant_id, step_type, content, version, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, variantId, stepType, typeof content === 'string' ? content : JSON.stringify(content), version, now);
    return { id, variantId, stepType, version, created_at: now };
  }

  // ==================== Helpers ====================

  _deserializeVariant(row) {
    return {
      ...row,
      strategy_brief: row.strategy_brief ? JSON.parse(row.strategy_brief) : null,
      storyboard: row.storyboard ? JSON.parse(row.storyboard) : null,
      ai_score_detail: row.ai_score_detail ? JSON.parse(row.ai_score_detail) : null,
    };
  }
}

module.exports = new VariantDAO();
