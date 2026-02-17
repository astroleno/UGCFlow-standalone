/**
 * 迁移 012：分级标准持久化
 *
 * 在 projects 表添加 tier_config 字段，存储 A/B/C 分级阈值
 * 格式：JSON 字符串，如 {"a_min":8,"b_min":6}，A≥a_min, B≥b_min且<a_min, C<b_min
 */

module.exports = {
  up(db) {
    try {
      db.exec(`ALTER TABLE projects ADD COLUMN tier_config TEXT`);
    } catch (e) {
      if (!e.message?.includes('duplicate column')) throw e;
    }
  },

  down(db) {
    // SQLite 不支持 DROP COLUMN，保留空实现
  },
};
