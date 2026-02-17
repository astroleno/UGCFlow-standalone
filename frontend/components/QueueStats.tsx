/**
 * 队列统计组件
 * 
 * 功能：
 * - 显示全局任务统计
 * - 各任务类型并发池使用率
 */

import React from 'react';

interface QueueStatsProps {
  stats: {
    pending: number;
    running: number;
    completed: number;
    failed: number;
  };
}

export default function QueueStats({ stats }: QueueStatsProps) {
  const total = stats.pending + stats.running + stats.completed + stats.failed;

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
      gap: '16px',
      marginBottom: '24px',
    }}>
      <StatCard
        label="待执行"
        value={stats.pending}
        total={total}
        color="#ff9800"
      />
      <StatCard
        label="执行中"
        value={stats.running}
        total={total}
        color="#2196f3"
      />
      <StatCard
        label="已完成"
        value={stats.completed}
        total={total}
        color="#4caf50"
      />
      <StatCard
        label="失败"
        value={stats.failed}
        total={total}
        color="#f44336"
      />
    </div>
  );
}

interface StatCardProps {
  label: string;
  value: number;
  total: number;
  color: string;
}

function StatCard({ label, value, total, color }: StatCardProps) {
  const percentage = total > 0 ? Math.round((value / total) * 100) : 0;

  return (
    <div style={{
      border: '1px solid #e0e0e0',
      borderRadius: '8px',
      padding: '16px',
      backgroundColor: '#fff',
      boxSizing: 'border-box',
    }}>
      <div style={{ fontSize: '14px', color: '#757575', marginBottom: '8px' }}>
        {label}
      </div>
      <div style={{ fontSize: '24px', fontWeight: 'bold', color, marginBottom: '4px' }}>
        {value}
      </div>
      <div style={{ fontSize: '12px', color: '#9e9e9e' }}>
        {percentage}%
      </div>
    </div>
  );
}
