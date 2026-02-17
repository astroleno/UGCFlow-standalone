/**
 * 迁移 011：variants 表新增 tone_detail 字段
 *
 * 存储调性的详情说明（来自 fission_config.toneDetails），供 Pipeline 生成时使用
 * 不参与唯一约束，向下兼容：已有数据 tone_detail 默认为 ''
 */

module.exports = {
  up(db) {
    try {
      db.exec(`ALTER TABLE variants ADD COLUMN tone_detail TEXT DEFAULT ''`);
    } catch (e) {
      if (!e.message?.includes('duplicate column')) throw e;
    }
  },

  down(db) {
    try {
      db.exec(`ALTER TABLE variants DROP COLUMN tone_detail`);
    } catch (e) {
      if (!e.message?.includes('no such column')) throw e;
    }
  },
};
