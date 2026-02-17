/**
 * 迁移 002：为 projects 表添加 sd2_video_parse_path 字段
 * 用于存储对标视频解析结果文件路径，便于项目列表快速判断是否已有解析
 */

module.exports = {
  up(db) {
    try {
      db.exec(`ALTER TABLE projects ADD COLUMN sd2_video_parse_path TEXT`);
    } catch (e) {
      if (!e.message?.includes('duplicate column')) throw e;
    }
  },
  down(db) {
    // SQLite 不支持 DROP COLUMN，保留空实现
  },
};
