/**
 * 迁移 008：variants 表新增 platform 字段
 *
 * 支持多平台裂变，platform 参与唯一约束
 * 向下兼容：已有数据 platform 默认为 ''
 */

module.exports = {
  up(db) {
    // 1. 添加 platform 列
    try {
      db.exec(`ALTER TABLE variants ADD COLUMN platform TEXT DEFAULT ''`);
    } catch (e) {
      if (!e.message?.includes('duplicate column')) throw e;
    }

    // 2. 删除旧唯一索引（不含 platform）
    db.exec(`DROP INDEX IF EXISTS idx_variants_unique_combo`);

    // 3. 创建新唯一索引（含 platform）
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_variants_unique_combo
      ON variants(project_id, target_audience, scene, tone, template_id, duration_target, platform)
    `);
  },

  down(db) {
    db.exec(`DROP INDEX IF EXISTS idx_variants_unique_combo`);
    try {
      db.exec(`ALTER TABLE variants DROP COLUMN platform`);
    } catch (e) {
      if (!e.message?.includes('no such column')) throw e;
    }
    // 恢复旧唯一索引
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_variants_unique_combo
      ON variants(project_id, target_audience, scene, tone, template_id, duration_target)
    `);
  },
};
