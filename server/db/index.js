/**
 * SQLite 数据库管理器
 * 
 * 特性：
 * - 使用 better-sqlite3（同步 API，性能优秀）
 * - WAL 模式（支持并发读）
 * - 自动迁移（启动时检查版本）
 * - 准备好的语句缓存（预编译 SQL）
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const config = require('../config');

// 数据库文件路径
const DB_DIR = path.join(config.ROOT_DIR, 'data');
const DB_PATH = path.join(DB_DIR, 'ugcflow.db');

class DatabaseManager {
  constructor(dbPath = DB_PATH) {
    // 确保 data 目录存在
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }

    this.db = new Database(dbPath);
    
    // 启用 WAL 模式（Write-Ahead Logging，支持并发读）
    this.db.pragma('journal_mode = WAL');
    
    // 启用外键约束
    this.db.pragma('foreign_keys = ON');
    
    // SQL 语句缓存（预编译语句）
    this._preparedStatements = new Map();
    
    console.log(`[DB] 数据库连接已建立: ${dbPath}`);
  }

  /**
   * 运行迁移
   * 扫描 migrations 目录下的所有迁移文件并按顺序执行
   */
  migrate() {
    const migrationsDir = path.join(__dirname, 'migrations');
    
    if (!fs.existsSync(migrationsDir)) {
      console.log('[DB] migrations 目录不存在，跳过迁移');
      return;
    }

    // 创建迁移记录表
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS migrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        executed_at INTEGER NOT NULL
      )
    `);

    // 获取已执行的迁移
    const executed = new Set(
      this.db.prepare('SELECT name FROM migrations').all().map(row => row.name)
    );

    // 读取所有迁移文件
    const files = fs.readdirSync(migrationsDir)
      .filter(f => f.endsWith('.js'))
      .sort(); // 按文件名排序

    const pending = files.filter((f) => !executed.has(f));
    if (pending.length === 0) {
      // 全部已执行，不逐条打印
      return;
    }

    console.log(`[DB] 执行 ${pending.length} 个待迁移...`);

    for (const file of pending) {
      console.log(`[DB] 执行迁移: ${file}`);
      const migration = require(path.join(migrationsDir, file));
      
      // 在事务中执行迁移
      const transaction = this.db.transaction(() => {
        migration.up(this.db);
        this.db.prepare('INSERT INTO migrations (name, executed_at) VALUES (?, ?)')
          .run(file, Date.now());
      });
      
      transaction();
      console.log(`[DB] ✅ 迁移完成: ${file}`);
    }
  }

  /**
   * 获取预编译语句（带缓存）
   * @param {string} sql - SQL 语句
   * @returns {Statement} 预编译语句
   */
  prepare(sql) {
    if (!this._preparedStatements.has(sql)) {
      this._preparedStatements.set(sql, this.db.prepare(sql));
    }
    return this._preparedStatements.get(sql);
  }

  /**
   * 关闭数据库连接
   */
  close() {
    this.db.close();
    console.log('[DB] 数据库连接已关闭');
  }

  /**
   * 获取数据库实例（用于直接操作）
   */
  getDB() {
    return this.db;
  }
}

// 单例模式
const instance = new DatabaseManager();

// 启动时自动运行迁移
instance.migrate();

module.exports = instance;
