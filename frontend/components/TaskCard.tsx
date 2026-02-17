/**
 * 任务卡片组件
 * 
 * 功能：
 * - 显示任务信息
 * - 实时进度条
 * - 操作按钮
 */

import React from 'react';
import { Task } from '../services/api';

interface TaskCardProps {
  task: Task;
}

export default function TaskCard({ task }: TaskCardProps) {
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending': return '#ff9800';
      case 'running': return '#2196f3';
      case 'completed': return '#4caf50';
      case 'failed': return '#f44336';
      case 'cancelled': return '#9e9e9e';
      default: return '#757575';
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'video': return '视频生成';
      case 'image': return '图片处理';
      case 'vlm': return 'VLM 分析';
      case 'export': return '导出';
      default: return type;
    }
  };

  return (
    <div style={{
      border: '1px solid #e0e0e0',
      borderRadius: '8px',
      padding: '16px',
      backgroundColor: '#fff',
      boxSizing: 'border-box',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <div>
          <span style={{ 
            fontSize: '14px', 
            fontWeight: 'bold',
            marginRight: '8px',
          }}>
            {getTypeLabel(task.type)}
          </span>
          <span style={{
            padding: '2px 8px',
            borderRadius: '4px',
            backgroundColor: getStatusColor(task.status),
            color: 'white',
            fontSize: '12px',
          }}>
            {task.status}
          </span>
        </div>
        <div style={{ fontSize: '12px', color: '#757575' }}>
          {task.created_at ? new Date(task.created_at).toLocaleString() : ''}
        </div>
      </div>

      {/* 进度条 */}
      {task.status === 'running' && (
        <div style={{ marginBottom: '12px' }}>
          <div style={{ 
            width: '100%', 
            height: '8px', 
            backgroundColor: '#e0e0e0', 
            borderRadius: '4px',
            overflow: 'hidden',
          }}>
            <div style={{
              width: `${task.progress || 0}%`,
              height: '100%',
              backgroundColor: '#2196f3',
              transition: 'width 0.3s',
            }} />
          </div>
          <div style={{ fontSize: '12px', color: '#757575', marginTop: '4px' }}>
            {task.progress || 0}%
          </div>
        </div>
      )}

      {/* 错误信息 */}
      {task.error && (
        <div style={{
          padding: '8px',
          backgroundColor: '#ffebee',
          borderRadius: '4px',
          marginBottom: '12px',
          fontSize: '12px',
          color: '#c62828',
        }}>
          {task.error}
        </div>
      )}

      {/* 结果信息 */}
      {task.status === 'completed' && task.result && (
        <div style={{ fontSize: '12px', color: '#4caf50' }}>
          ✅ 任务完成
        </div>
      )}
    </div>
  );
}
