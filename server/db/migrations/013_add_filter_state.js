/**
 * 迁移 013：Step2 筛选状态持久化
 *
 * 在 projects 表添加 filter_state 字段，存储用户筛选状态（取消选中的标签）
 * 格式：JSON 字符串，如 {"tier":["C"],"target_audience":["某客群"]}，key 为维度，value 为被取消选中的标签数组
 */

module.exports = {
  up(db) {
    try {
      db.exec(`ALTER TABLE projects ADD COLUMN filter_state TEXT`);
    } catch (e) {
      if (!e.message?.includes('duplicate column')) throw e;
    }
  },

  down(db) {
    // SQLite 不支持 DROP COLUMN，保留空实现
  },
};
