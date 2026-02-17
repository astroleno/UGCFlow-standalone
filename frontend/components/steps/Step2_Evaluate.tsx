import React, { useEffect, useMemo, useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../services/api';
import { AppState } from '../../types';

interface EvaluationItem {
  variant_id: string;
  combo: {
    target_audience: string;
    scene: string;
    tone: string;
    template_id?: string;
    platform: string;
    region: string;
  };
  scores: {
    feasibility: number;
    relevance: number;
    creativity: number;
    engagement: number;
  };
  total_score: number;
  tier: 'A' | 'B' | 'C';
  reason: string;
}

interface Step2EvaluateProps {
  state: AppState;
  updateState: (updates: Partial<AppState>) => void;
  onNext: () => void;
  goToStep: (step: number) => void;
}

export default function Step2_Evaluate({
  state,
  updateState,
  onNext,
  goToStep,
}: Step2EvaluateProps) {
  const { toast } = useToast();
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tierFilter, setTierFilter] = useState<'ALL' | 'A' | 'B' | 'C'>('ALL');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);

  const projectId = state.projectId;

  const loadEvaluations = async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const result = await api.evaluateVariants(projectId);
      const list = result.evaluations || [];
      setEvaluations(list);
      if (result.selectedIds && result.selectedIds.length > 0) {
        setSelectedIds(result.selectedIds);
      } else {
        setSelectedIds(list.filter((item) => item.tier === 'A').map((item) => item.variant_id));
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : '加载评估结果失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvaluations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const visibleEvaluations = useMemo(() => {
    if (tierFilter === 'ALL') return evaluations;
    return evaluations.filter((item) => item.tier === tierFilter);
  }, [evaluations, tierFilter]);

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      return [...prev, id];
    });
  };

  const saveSelection = async () => {
    if (!projectId) return;
    setSaving(true);
    try {
      await api.saveStep2State(projectId, selectedIds);
      toast('勾选结果已保存');
    } catch (error) {
      toast(error instanceof Error ? error.message : '保存勾选失败');
    } finally {
      setSaving(false);
    }
  };

  const startSelected = async () => {
    if (!projectId) return;
    if (selectedIds.length === 0) {
      toast('请至少勾选一个变体');
      return;
    }

    setStarting(true);
    try {
      await api.saveStep2State(projectId, selectedIds);
      await api.startSelectedVariants(projectId, selectedIds);
      updateState({ campaignView: 'progress' });
      toast(`已启动 ${selectedIds.length} 个变体`);
      onNext();
    } catch (error) {
      toast(error instanceof Error ? error.message : '启动失败');
    } finally {
      setStarting(false);
    }
  };

  if (!projectId) {
    return (
      <section className="max-w-5xl mx-auto py-8">
        <div className="border border-border bg-white p-6">
          <p className="text-sm text-muted-foreground">当前没有项目，请先回到项目列表创建或进入项目。</p>
          <button
            type="button"
            onClick={() => goToStep(0)}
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
        <h2 className="text-2xl font-bold tracking-tight">评估筛选</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          评估结果来自后端真实计算，勾选后可直接启动选中变体。
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(['ALL', 'A', 'B', 'C'] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tier)}
              className={`h-9 px-3 text-sm border ${
                tierFilter === tier ? 'border-accent text-accent font-semibold' : 'border-border'
              }`}
            >
              {tier === 'ALL' ? '全部' : `${tier} 档`}
            </button>
          ))}
          <button
            type="button"
            onClick={loadEvaluations}
            disabled={loading}
            className="h-9 px-3 text-sm border border-border ml-2 disabled:opacity-50"
          >
            {loading ? '刷新中...' : '刷新评估'}
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(visibleEvaluations.map((item) => item.variant_id))}
            className="h-9 px-3 text-sm border border-border"
          >
            全选当前筛选
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="h-9 px-3 text-sm border border-border"
          >
            清空勾选
          </button>
        </div>

        <div className="mt-3 text-sm text-muted-foreground">
          已勾选 {selectedIds.length} / {evaluations.length}
        </div>

        <div className="mt-4 overflow-x-auto border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-background">
              <tr>
                <th className="text-left px-3 py-2 border-b border-border">选择</th>
                <th className="text-left px-3 py-2 border-b border-border">客群</th>
                <th className="text-left px-3 py-2 border-b border-border">场景</th>
                <th className="text-left px-3 py-2 border-b border-border">调性</th>
                <th className="text-left px-3 py-2 border-b border-border">分数</th>
                <th className="text-left px-3 py-2 border-b border-border">分级</th>
                <th className="text-left px-3 py-2 border-b border-border">原因</th>
              </tr>
            </thead>
            <tbody>
              {visibleEvaluations.map((item) => (
                <tr key={item.variant_id} className="border-b border-border last:border-b-0">
                  <td className="px-3 py-2 align-top">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(item.variant_id)}
                      onChange={() => toggleSelection(item.variant_id)}
                    />
                  </td>
                  <td className="px-3 py-2 align-top">{item.combo.target_audience || '-'}</td>
                  <td className="px-3 py-2 align-top">{item.combo.scene || '-'}</td>
                  <td className="px-3 py-2 align-top">{item.combo.tone || '-'}</td>
                  <td className="px-3 py-2 align-top">{item.total_score.toFixed(1)}</td>
                  <td className="px-3 py-2 align-top">{item.tier}</td>
                  <td className="px-3 py-2 align-top max-w-sm">{item.reason || '-'}</td>
                </tr>
              ))}
              {!loading && visibleEvaluations.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                    暂无评估结果，请先在上一步启动裂变任务。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={saveSelection}
            disabled={saving || loading}
            className="h-10 px-4 border border-border text-sm disabled:opacity-50"
          >
            {saving ? '保存中...' : '保存勾选'}
          </button>
          <button
            type="button"
            onClick={startSelected}
            disabled={starting || loading || selectedIds.length === 0}
            className="h-10 px-4 bg-accent text-white text-sm font-semibold disabled:opacity-50"
          >
            {starting ? '启动中...' : `启动 ${selectedIds.length} 个变体`}
          </button>
          <button
            type="button"
            onClick={() => goToStep(1)}
            className="h-10 px-4 border border-border text-sm"
          >
            返回上一步
          </button>
        </div>
      </div>
    </section>
  );
}
