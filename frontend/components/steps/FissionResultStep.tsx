import React, { useEffect, useMemo, useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../services/api';
import { AppState } from '../../types';

interface VariantItem {
  id: string;
  target_audience: string;
  scene: string | null;
  tone: string | null;
  status: string;
  strategy_brief?: unknown;
  storyboard?: unknown;
  sd2_prompt?: string;
  ai_score?: number;
  error?: string;
}

interface FissionResultStepProps {
  state: AppState;
  updateState: (updates: Partial<AppState>) => void;
  onBack: () => void;
}

export default function FissionResultStep({
  state,
  updateState,
  onBack,
}: FissionResultStepProps) {
  const { toast } = useToast();
  const [variants, setVariants] = useState<VariantItem[]>([]);
  const [pipelineStatus, setPipelineStatus] = useState<string | null>(null);
  const [totalVariants, setTotalVariants] = useState(0);
  const [completedVariants, setCompletedVariants] = useState(0);
  const [loading, setLoading] = useState(false);
  const [retryingFailed, setRetryingFailed] = useState(false);

  const projectId = state.projectId;

  const loadVariants = async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const result = await api.getVariants(projectId);
      setVariants(result.variants || []);
      setPipelineStatus(result.project?.pipeline_status || null);
      setTotalVariants(result.project?.total_variants || 0);
      setCompletedVariants(result.project?.completed_variants || 0);
    } catch (error) {
      toast(error instanceof Error ? error.message : '加载结果失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVariants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    if (pipelineStatus && pipelineStatus !== 'running') return;

    const timer = setInterval(() => {
      loadVariants();
    }, 4000);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, pipelineStatus]);

  const progressPercent = useMemo(() => {
    if (totalVariants <= 0) return 0;
    return Math.round((completedVariants / totalVariants) * 100);
  }, [completedVariants, totalVariants]);

  const failedCount = variants.filter((item) => item.status === 'failed').length;

  const retryFailed = async () => {
    if (!projectId || failedCount === 0) return;
    setRetryingFailed(true);
    try {
      const result = await api.retryFailedVariants(projectId);
      toast(`已重试 ${result.retryCount} 个失败变体`);
      await loadVariants();
    } catch (error) {
      toast(error instanceof Error ? error.message : '重试失败变体失败');
    } finally {
      setRetryingFailed(false);
    }
  };

  if (!projectId) {
    return (
      <section className="max-w-5xl mx-auto py-8">
        <div className="border border-border bg-white p-6">
          <p className="text-sm text-muted-foreground">当前没有项目，请回到项目列表。</p>
          <button
            type="button"
            onClick={() => updateState({ step: 0 })}
            className="mt-4 h-10 px-4 border border-border text-sm"
          >
            返回项目列表
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-6xl mx-auto py-8">
      <div className="border border-border bg-white p-6 shadow-sm">
        <h2 className="text-2xl font-bold tracking-tight">结果总览</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          展示当前项目的真实变体状态与结果。运行中会自动轮询刷新。
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <div className="border border-border p-3">
            <div className="text-xs text-muted-foreground">Pipeline 状态</div>
            <div className="mt-1 text-base font-semibold">{pipelineStatus || '-'}</div>
          </div>
          <div className="border border-border p-3">
            <div className="text-xs text-muted-foreground">总变体</div>
            <div className="mt-1 text-base font-semibold">{totalVariants}</div>
          </div>
          <div className="border border-border p-3">
            <div className="text-xs text-muted-foreground">已完成</div>
            <div className="mt-1 text-base font-semibold">{completedVariants}</div>
          </div>
          <div className="border border-border p-3">
            <div className="text-xs text-muted-foreground">进度</div>
            <div className="mt-1 text-base font-semibold">{progressPercent}%</div>
          </div>
        </div>

        <div className="mt-4 h-2 bg-background border border-border">
          <div className="h-full bg-accent" style={{ width: `${progressPercent}%` }} />
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={loadVariants}
            disabled={loading}
            className="h-10 px-4 border border-border text-sm disabled:opacity-50"
          >
            {loading ? '刷新中...' : '刷新结果'}
          </button>
          <button
            type="button"
            onClick={retryFailed}
            disabled={retryingFailed || failedCount === 0}
            className="h-10 px-4 border border-border text-sm disabled:opacity-50"
          >
            {retryingFailed ? '重试中...' : `重试失败项 (${failedCount})`}
          </button>
          <button
            type="button"
            onClick={onBack}
            className="h-10 px-4 border border-border text-sm"
          >
            返回评估页
          </button>
          <button
            type="button"
            onClick={() => updateState({ step: 0 })}
            className="h-10 px-4 border border-border text-sm"
          >
            返回项目列表
          </button>
        </div>

        <div className="mt-4 overflow-x-auto border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-background">
              <tr>
                <th className="text-left px-3 py-2 border-b border-border">变体 ID</th>
                <th className="text-left px-3 py-2 border-b border-border">客群</th>
                <th className="text-left px-3 py-2 border-b border-border">场景</th>
                <th className="text-left px-3 py-2 border-b border-border">调性</th>
                <th className="text-left px-3 py-2 border-b border-border">状态</th>
                <th className="text-left px-3 py-2 border-b border-border">AI 评分</th>
                <th className="text-left px-3 py-2 border-b border-border">错误</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((item) => (
                <tr key={item.id} className="border-b border-border last:border-b-0">
                  <td className="px-3 py-2">{item.id}</td>
                  <td className="px-3 py-2">{item.target_audience || '-'}</td>
                  <td className="px-3 py-2">{item.scene || '-'}</td>
                  <td className="px-3 py-2">{item.tone || '-'}</td>
                  <td className="px-3 py-2">{item.status}</td>
                  <td className="px-3 py-2">{item.ai_score != null ? item.ai_score.toFixed(1) : '-'}</td>
                  <td className="px-3 py-2 max-w-xs">{item.error || '-'}</td>
                </tr>
              ))}
              {!loading && variants.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                    暂无变体结果。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
