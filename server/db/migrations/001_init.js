/**
 * 初始数据库迁移
 * 创建 PROJECTS、TASKS、TASK_EVENTS 表
 */

module.exports = {
  /**
   * 执行迁移（创建表）
   * @param {Database} db - better-sqlite3 数据库实例
   */
  up(db) {
    // PROJECTS 表：项目信息
    db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        product_image_path TEXT,
        product_info TEXT,
        target_audience TEXT,
        current_step INTEGER DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);

    // TASKS 表：任务信息
    db.exec(`
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        type TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        provider TEXT,
        external_id TEXT,
        params TEXT, -- JSON 字符串
        result TEXT, -- JSON 字符串
        error TEXT,
        progress INTEGER DEFAULT 0,
        priority INTEGER DEFAULT 5,
        retry_count INTEGER DEFAULT 0,
        max_retries INTEGER DEFAULT 3,
        created_at INTEGER NOT NULL,
        started_at INTEGER,
        updated_at INTEGER NOT NULL,
        completed_at INTEGER,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )
    `);

    // TASK_EVENTS 表：任务事件日志
    db.exec(`
      CREATE TABLE IF NOT EXISTS task_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        message TEXT,
        data TEXT, -- JSON 字符串
        created_at INTEGER NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
      )
    `);

    // 创建索引
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_tasks_type ON tasks(type);
      CREATE INDEX IF NOT EXISTS idx_tasks_updated_at ON tasks(updated_at);
      CREATE INDEX IF NOT EXISTS idx_task_events_task_id ON task_events(task_id);
      CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
    `);
  },

  /**
   * 回滚迁移（删除表）
   * @param {Database} db - better-sqlite3 数据库实例
   */
  down(db) {
    db.exec(`
      DROP INDEX IF EXISTS idx_projects_status;
      DROP INDEX IF EXISTS idx_task_events_task_id;
      DROP INDEX IF EXISTS idx_tasks_updated_at;
      DROP INDEX IF EXISTS idx_tasks_type;
      DROP INDEX IF EXISTS idx_tasks_status;
      DROP INDEX IF EXISTS idx_tasks_project_id;
      DROP TABLE IF EXISTS task_events;
      DROP TABLE IF EXISTS tasks;
      DROP TABLE IF EXISTS projects;
    `);
  },
};
