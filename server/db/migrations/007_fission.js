/**
 * 迁移 007：裂变模式 — 扩展 projects + 新建 variants（project_id）
 *
 * v2 架构：复用 projects 表，variants 挂 project_id
 * - 删除 005 的 campaigns/variants/variant_outputs（campaign 架构废弃）
 * - 扩展 projects：fission_config, total_variants, completed_variants, pipeline_status
 * - 新建 variants（project_id FK，ON DELETE CASCADE）
 * - 新建 variant_outputs（step_type CHECK 约束）
 *
 * 采纳 Review：scene/tone/template_id 用 DEFAULT '' 替代 NULL，唯一索引简化
 */

module.exports = {
  up(db) {
    // 1. 删除旧 campaign 架构表（按 FK 依赖顺序）
    db.exec(`DROP TABLE IF EXISTS variant_outputs`);
    db.exec(`DROP TABLE IF EXISTS variants`);
    db.exec(`DROP TABLE IF EXISTS campaigns`);

    // 2. 扩展 projects 表
    const alterCols = [
      ['fission_config', 'TEXT'],
      ['total_variants', 'INTEGER DEFAULT 0'],
      ['completed_variants', 'INTEGER DEFAULT 0'],
      ['pipeline_status', 'TEXT'],
    ];
    for (const [name, type] of alterCols) {
      try {
        db.exec(`ALTER TABLE projects ADD COLUMN ${name} ${type}`);
      } catch (e) {
        if (!e.message?.includes('duplicate column')) throw e;
      }
    }

    // 3. variants 表（project_id，DEFAULT '' 避免 NULL 唯一约束问题）
    db.exec(`
      CREATE TABLE variants (
        id              TEXT PRIMARY KEY,
        project_id      TEXT NOT NULL,
        target_audience TEXT NOT NULL,
        scene           TEXT DEFAULT '',
        tone            TEXT DEFAULT '',
        template_id     TEXT DEFAULT '',
        duration_target INTEGER DEFAULT 0,
        status          TEXT DEFAULT 'pending',
        strategy_brief  TEXT,
        storyboard      TEXT,
        sd2_prompt      TEXT,
        ai_score        REAL,
        ai_score_detail TEXT,
        error           TEXT,
        created_at      INTEGER,
        started_at      INTEGER,
        completed_at    INTEGER,
        updated_at      INTEGER,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )
    `);

    // 4. variant_outputs 表（step_type CHECK）
    db.exec(`
      CREATE TABLE variant_outputs (
        id         TEXT PRIMARY KEY,
        variant_id TEXT NOT NULL,
        step_type  TEXT NOT NULL CHECK(step_type IN ('strategy_brief', 'storyboard', 'prompt')),
        content    TEXT,
        version    INTEGER DEFAULT 1,
        created_at INTEGER,
        FOREIGN KEY (variant_id) REFERENCES variants(id) ON DELETE CASCADE
      )
    `);

    // 5. 索引
    db.exec(`CREATE INDEX IF NOT EXISTS idx_variants_project_id ON variants(project_id)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_variants_status ON variants(status)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_variants_updated_at ON variants(updated_at)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_variant_outputs_variant_id ON variant_outputs(variant_id)`);

    // 6. 唯一约束（无 COALESCE，DEFAULT '' 已处理空值）
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_variants_unique_combo
      ON variants(project_id, target_audience, scene, tone, template_id, duration_target)
    `);
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_variant_outputs_unique
      ON variant_outputs(variant_id, step_type, version)
    `);
  },

  down(db) {
    db.exec(`DROP INDEX IF EXISTS idx_variant_outputs_unique`);
    db.exec(`DROP INDEX IF EXISTS idx_variants_unique_combo`);
    db.exec(`DROP INDEX IF EXISTS idx_variant_outputs_variant_id`);
    db.exec(`DROP INDEX IF EXISTS idx_variants_updated_at`);
    db.exec(`DROP INDEX IF EXISTS idx_variants_status`);
    db.exec(`DROP INDEX IF EXISTS idx_variants_project_id`);
    db.exec(`DROP TABLE IF EXISTS variant_outputs`);
    db.exec(`DROP TABLE IF EXISTS variants`);
    // 不恢复 campaigns（需手动执行 005 的 up）
  },
};
