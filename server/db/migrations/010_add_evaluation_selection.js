/**
 * 迁移 010：Step2 评估筛选持久化
 *
 * 在 projects 表添加 evaluation_selection 字段，存储用户勾选的变体 ID 列表
 * 格式：JSON 字符串，如 ["id1","id2"]，用于刷新后恢复筛选状态
 */

module.exports = {
  up(db) {
    try {
      db.exec(`ALTER TABLE projects ADD COLUMN evaluation_selection TEXT`);
    } catch (e) {
      if (!e.message?.includes('duplicate column')) throw e;
    }
  },

  down(db) {
    // SQLite 不支持 DROP COLUMN，保留空实现
  },
};
