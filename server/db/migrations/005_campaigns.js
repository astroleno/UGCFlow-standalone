/**
 * 迁移 005：裂变批次表 campaigns、variants、variant_outputs
 * 用于自动化裂变模式：单页输入 → 批量执行 → 多版本结果
 *
 * 状态机：campaigns.status = draft → running → completed|failed|cancelled
 * 唯一约束：variants 防重复组合；variant_outputs 防脏写
 */

module.exports = {
  up(db) {
    // campaigns 表：批次层（共享商品分析、视频解析）
    db.exec(`
      CREATE TABLE IF NOT EXISTS campaigns (
        id TEXT PRIMARY KEY,
        name TEXT,
        product_image_path TEXT,
        product_info TEXT,
        product_analysis TEXT,
        reference_videos TEXT,
        reference_video_parses TEXT,
        fission_config TEXT,
        status TEXT DEFAULT 'draft',
        total_variants INTEGER DEFAULT 0,
        completed_variants INTEGER DEFAULT 0,
        cancelled_at INTEGER,
        created_at INTEGER,
        updated_at INTEGER
      )
    `);

    // variants 表：变体层（每个裂变组合）
    db.exec(`
      CREATE TABLE IF NOT EXISTS variants (
        id TEXT PRIMARY KEY,
        campaign_id TEXT NOT NULL,
        target_audience TEXT NOT NULL,
        scene TEXT,
        tone TEXT,
        template_id TEXT,
        duration_target INTEGER,
        status TEXT DEFAULT 'pending',
        strategy_brief TEXT,
        storyboard TEXT,
        sd2_prompt TEXT,
        ai_score REAL,
        ai_score_detail TEXT,
        error TEXT,
        created_at INTEGER,
        started_at INTEGER,
        completed_at INTEGER,
        updated_at INTEGER,
        FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
      )
    `);

    // variant_outputs 表：版本输出层（支持重跑保留历史）
    db.exec(`
      CREATE TABLE IF NOT EXISTS variant_outputs (
        id TEXT PRIMARY KEY,
        variant_id TEXT NOT NULL,
        step_type TEXT NOT NULL,
        content TEXT,
        version INTEGER DEFAULT 1,
        created_at INTEGER,
        FOREIGN KEY (variant_id) REFERENCES variants(id) ON DELETE CASCADE
      )
    `);

    // 索引
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_variants_campaign_id ON variants(campaign_id);
      CREATE INDEX IF NOT EXISTS idx_variants_status ON variants(status);
      CREATE INDEX IF NOT EXISTS idx_variants_updated_at ON variants(updated_at);
      CREATE INDEX IF NOT EXISTS idx_variant_outputs_variant_id ON variant_outputs(variant_id);
    `);

    // 唯一约束：variant_outputs 防重复写入
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_variant_outputs_unique
      ON variant_outputs(variant_id, step_type, version)
    `);

    // 唯一约束：variants 防重复组合（COALESCE 处理 NULL）
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_variants_unique
      ON variants(
        campaign_id,
        target_audience,
        COALESCE(scene, ''),
        COALESCE(tone, ''),
        COALESCE(template_id, ''),
        COALESCE(duration_target, 0)
      )
    `);
  },

  down(db) {
    db.exec(`
      DROP INDEX IF EXISTS idx_variants_unique;
      DROP INDEX IF EXISTS idx_variant_outputs_unique;
      DROP INDEX IF EXISTS idx_variant_outputs_variant_id;
      DROP INDEX IF EXISTS idx_variants_updated_at;
      DROP INDEX IF EXISTS idx_variants_status;
      DROP INDEX IF EXISTS idx_variants_campaign_id;
      DROP TABLE IF EXISTS variant_outputs;
      DROP TABLE IF EXISTS variants;
      DROP TABLE IF EXISTS campaigns;
    `);
  },
};
