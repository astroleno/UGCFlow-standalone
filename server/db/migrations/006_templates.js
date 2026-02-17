/**
 * 迁移 006：模板库表 templates
 * 用于存储预解析的参考视频 JSON，裂变时零延迟加载
 */

module.exports = {
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        source_video_url TEXT,
        video_parse TEXT NOT NULL,
        beat_structure TEXT,
        duration_sec INTEGER,
        tags TEXT,
        parse_version INTEGER DEFAULT 1,
        usage_count INTEGER DEFAULT 0,
        is_active INTEGER DEFAULT 1,
        created_at INTEGER,
        updated_at INTEGER
      )
    `);

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_templates_is_active ON templates(is_active);
    `);
  },

  down(db) {
    db.exec(`
      DROP INDEX IF EXISTS idx_templates_is_active;
      DROP TABLE IF EXISTS templates;
    `);
  },
};
