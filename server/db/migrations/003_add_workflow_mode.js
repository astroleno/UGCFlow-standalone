/**
 * 迁移 003：为 projects 表添加 workflow_mode 字段
 * 用于持久化用户选择的模式：classic（经典模式）| seedance（SD 快速模式）
 */

module.exports = {
  up(db) {
    try {
      db.exec(`ALTER TABLE projects ADD COLUMN workflow_mode TEXT DEFAULT 'classic'`);
    } catch (e) {
      if (!e.message?.includes('duplicate column')) throw e;
    }
  },
  down(db) {
    // SQLite 不支持 DROP COLUMN，保留空实现
  },
};
