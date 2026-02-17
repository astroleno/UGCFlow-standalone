/**
 * 任务仪表板组件
 * 
 * 功能：
 * - 显示全局任务统计
 * - 实时任务列表
 * - 项目筛选
 */

import React, { useState, useEffect } from 'react';
import { useWebSocket } from '../hooks/useWebSocket';
import { api, Project, Task } from '../services/api';
import TaskCard from './TaskCard';
import QueueStats from './QueueStats';

export default function TaskDashboard() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [stats, setStats] = useState({
    pending: 0,
    running: 0,
    completed: 0,
    failed: 0,
  });

  // WebSocket 连接
  const { connected, lastMessage } = useWebSocket({
    subscribeAll: true,
    onMessage: (message) => {
      // 实时更新任务状态
      if (message.type.startsWith('task:')) {
        loadTasks();
        loadStats();
      }
    },
  });

  // 加载项目列表
  useEffect(() => {
    loadProjects();
  }, []);

  // 加载任务和统计
  useEffect(() => {
    loadTasks();
    loadStats();
    const interval = setInterval(() => {
      loadTasks();
      loadStats();
    }, 5000); // 每5秒刷新一次
    return () => clearInterval(interval);
  }, [selectedProjectId]);

  const loadProjects = async () => {
    try {
      const result = await api.getProjects({ status: 'active', page: 1, limit: 100 });
      setProjects(result.projects);
    } catch (error) {
      console.error('加载项目列表失败:', error);
    }
  };

  const loadTasks = async () => {
    try {
      if (selectedProjectId) {
        const projectTasks = await api.getProjectTasks(selectedProjectId);
        setTasks(projectTasks);
      } else {
        // 加载所有项目的任务（简化版，实际应该调用全局任务API）
        setTasks([]);
      }
    } catch (error) {
      console.error('加载任务列表失败:', error);
    }
  };

  const loadStats = async () => {
    try {
      // TODO: 调用队列统计API
      // const queueStats = await api.getQueueStats();
      // setStats(queueStats);
    } catch (error) {
      console.error('加载统计失败:', error);
    }
  };

  return (
    <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto' }}>
      <h1>任务仪表板</h1>
      
      {/* WebSocket 状态 */}
      <div style={{ marginBottom: '20px' }}>
        <span style={{ 
          padding: '4px 8px', 
          borderRadius: '4px', 
          backgroundColor: connected ? '#4caf50' : '#f44336',
          color: 'white',
          fontSize: '12px',
        }}>
          {connected ? '● 已连接' : '○ 未连接'}
        </span>
      </div>

      {/* 队列统计 */}
      <QueueStats stats={stats} />

      {/* 项目筛选 */}
      <div style={{ marginBottom: '20px' }}>
        <label>
          项目筛选：
          <select
            value={selectedProjectId || ''}
            onChange={(e) => setSelectedProjectId(e.target.value || null)}
            style={{ marginLeft: '10px', padding: '4px 8px' }}
          >
            <option value="">所有项目</option>
            {projects.map(project => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* 任务列表 */}
      <div>
        <h2>任务列表 ({tasks.length})</h2>
        {tasks.length === 0 ? (
          <p>暂无任务</p>
        ) : (
          <div style={{ display: 'grid', gap: '12px' }}>
            {tasks.map(task => (
              <TaskCard key={task.id} task={task} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
