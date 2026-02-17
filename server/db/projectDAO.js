/**
 * 项目数据访问对象 (Project DAO)
 * 
 * 封装项目的 CRUD 操作
 */

const db = require('./index');

class ProjectDAO {
  /**
   * 创建项目
   * @param {object} project - 项目对象
   * @param {string} project.id - 项目ID（UUID）
   * @param {string} project.name - 项目名称
   * @param {string} [project.product_image_path] - 产品图路径
   * @param {string} [project.product_info] - 产品介绍
   * @param {string} [project.target_audience] - 目标客群
   * @returns {object} 创建的项目对象
   */
  create(project) {
    const now = Date.now();
    const stmt = db.prepare(`
      INSERT INTO projects (id, name, status, product_image_path, product_info, target_audience, current_step, workflow_mode, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
      project.id,
      project.name || '未命名项目',
      project.status || 'active',
      project.product_image_path || null,
      project.product_info || null,
      project.target_audience || null,
      project.current_step || 1,
      project.workflow_mode || 'seedance',
      now,
      now
    );
    
    return this.findById(project.id);
  }

  /**
   * 根据ID查找项目
   * @param {string} id - 项目ID
   * @returns {object|null} 项目对象
   */
  findById(id) {
    const stmt = db.prepare('SELECT * FROM projects WHERE id = ?');
    const row = stmt.get(id);
    return row || null;
  }

  /**
   * 查找所有项目（支持筛选和分页）
   * @param {object} [filters] - 筛选条件
   * @param {string} [filters.status] - 状态筛选: 'active' | 'archived' | 'deleted'
   * @param {number} [filters.page] - 页码（从1开始）
   * @param {number} [filters.limit] - 每页数量
   * @returns {object} { projects: [...], total: number, page: number, limit: number }
   */
  findAll(filters = {}) {
    const { status, page = 1, limit = 20 } = filters;
    const offset = (page - 1) * limit;
    
    let sql = 'SELECT * FROM projects WHERE 1=1';
    const params = [];
    
    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    
    sql += ' ORDER BY updated_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);
    
    const stmt = db.prepare(sql);
    const projects = stmt.all(...params);
    
    // 获取总数
    let countSql = 'SELECT COUNT(*) as total FROM projects WHERE 1=1';
    const countParams = [];
    if (status) {
      countSql += ' AND status = ?';
      countParams.push(status);
    }
    const countStmt = db.prepare(countSql);
    const { total } = countStmt.get(...countParams);
    
    return {
      projects,
      total,
      page,
      limit,
    };
  }

  /**
   * 更新项目
   * @param {string} id - 项目ID
   * @param {object} changes - 要更新的字段
   * @returns {object|null} 更新后的项目对象
   */
  update(id, changes) {
    const allowedFields = ['name', 'status', 'product_image_path', 'product_info', 'target_audience', 'current_step', 'workflow_mode', 'sd2_video_parse_path'];
    const updates = [];
    const params = [];
    
    for (const [key, value] of Object.entries(changes)) {
      if (allowedFields.includes(key)) {
        updates.push(`${key} = ?`);
        params.push(value);
      }
    }
    
    if (updates.length === 0) {
      return this.findById(id);
    }
    
    updates.push('updated_at = ?');
    params.push(Date.now());
    params.push(id);
    
    const sql = `UPDATE projects SET ${updates.join(', ')} WHERE id = ?`;
    const stmt = db.prepare(sql);
    stmt.run(...params);
    
    return this.findById(id);
  }

  /**
   * 逻辑删除项目（设置 status='deleted'）
   * @param {string} id - 项目ID
   * @returns {object|null} 更新后的项目对象
   */
  delete(id) {
    return this.update(id, { status: 'deleted' });
  }

  /**
   * 物理删除项目（从数据库彻底删除）
   * @param {string} id - 项目ID
   * @returns {boolean} 是否删除成功
   */
  hardDelete(id) {
    const stmt = db.prepare('DELETE FROM projects WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }
}

module.exports = new ProjectDAO();
