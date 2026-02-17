import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_CLASSIC, DEFAULT_SD2 } from '../../constants';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../services/api';
import { AppState, Project, WorkflowMode } from '../../types';

interface Step0ProjectListProps {
  state: AppState;
  updateState: (updates: Partial<AppState>) => void;
  onNext: () => void;
  goToStep: (step: number) => void;
}

const LIST_LIMIT = 100;

function formatDate(timestamp: number) {
  if (!timestamp) return '-';
  return new Date(timestamp).toLocaleString('zh-CN', {
    hour12: false,
  });
}

function defaultProjectName() {
  return `新项目 ${new Date().toLocaleDateString('zh-CN')}`;
}

export default function Step0_ProjectList({
  state,
  updateState,
}: Step0ProjectListProps) {
  const { toast } = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');

  const [newProjectName, setNewProjectName] = useState(defaultProjectName());
  const [newWorkflowMode, setNewWorkflowMode] = useState<WorkflowMode>('seedance');
  const [creating, setCreating] = useState(false);
  const [openingProjectId, setOpeningProjectId] = useState<string | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.getProjects({ status: 'active', page: 1, limit: LIST_LIMIT });
      setProjects(result.projects || []);
    } catch (error) {
      const message = error instanceof Error ? error.message : '加载项目列表失败';
      toast(message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const filteredProjects = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return projects;
    return projects.filter((project) => {
      return (
        project.name.toLowerCase().includes(keyword) ||
        project.id.toLowerCase().includes(keyword)
      );
    });
  }, [projects, query]);

  const handleCreateProject = async () => {
    if (creating) return;

    const name = newProjectName.trim() || defaultProjectName();
    setCreating(true);
    try {
      const result = await api.createDraftProject(name, newWorkflowMode);
      updateState({
        step: 1,
        projectId: result.projectId,
        projectName: result.name,
        workflowMode: newWorkflowMode,
        productImage: null,
        productName: '',
        productInfo: '',
        targetAudience: '',
        campaignId: null,
        campaignView: null,
        classic: DEFAULT_CLASSIC,
        sd2: DEFAULT_SD2,
      });
      toast(`已创建项目：${result.name}`);
      setNewProjectName(defaultProjectName());
    } catch (error) {
      const message = error instanceof Error ? error.message : '创建项目失败';
      toast(message);
    } finally {
      setCreating(false);
    }
  };

  const handleOpenProject = async (project: Project) => {
    if (openingProjectId) return;

    setOpeningProjectId(project.id);
    try {
      const loaded = await api.loadProject(project.id);
      const workflowMode: WorkflowMode = loaded.workflowMode || 'seedance';
      const maxStep = workflowMode === 'seedance' ? 3 : 8;
      const targetStep = Math.max(1, Math.min(loaded.currentStep || 1, maxStep));

      updateState({
        step: targetStep,
        projectId: loaded.projectId,
        projectName: loaded.projectName || project.name,
        workflowMode,
        productImage: loaded.productImageUrl || null,
        productName: loaded.productName || '',
        productInfo: loaded.productInfo || '',
        targetAudience: loaded.targetAudience || '',
        campaignId: null,
        campaignView: null,
        classic: DEFAULT_CLASSIC,
        sd2: (loaded.sd2 as AppState['sd2']) || DEFAULT_SD2,
      });

      toast(`已进入项目：${loaded.projectName || project.name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : '打开项目失败';
      toast(message);
    } finally {
      setOpeningProjectId(null);
    }
  };

  const handleDeleteProject = async (project: Project) => {
    if (deletingProjectId) return;

    const confirmed = window.confirm(`确认彻底删除项目「${project.name}」吗？该操作不可恢复。`);
    if (!confirmed) return;

    setDeletingProjectId(project.id);
    try {
      await api.deleteProject(project.id, true);
      if (state.projectId === project.id) {
        updateState({
          step: 0,
          projectId: null,
          projectName: undefined,
          productImage: null,
          productName: '',
          productInfo: '',
          targetAudience: '',
          campaignId: null,
          campaignView: null,
          classic: DEFAULT_CLASSIC,
          sd2: DEFAULT_SD2,
        });
      }
      toast('项目已删除');
      await loadProjects();
    } catch (error) {
      const message = error instanceof Error ? error.message : '删除项目失败';
      toast(message);
    } finally {
      setDeletingProjectId(null);
    }
  };

  return (
    <section className="max-w-6xl mx-auto py-8">
      <div className="border border-border bg-white p-6 shadow-sm">
        <h2 className="text-2xl font-bold tracking-tight">项目列表</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          选择已有项目继续，或创建新项目开始生产流程。
        </p>

        <div className="mt-6 grid gap-3 md:grid-cols-[2fr_1fr_auto]">
          <input
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            placeholder="输入项目名称"
            className="h-10 px-3 border border-border bg-background text-sm"
          />
          <select
            value={newWorkflowMode}
            onChange={(e) => setNewWorkflowMode(e.target.value as WorkflowMode)}
            className="h-10 px-3 border border-border bg-background text-sm"
          >
            <option value="seedance">Seedance（裂变极速）</option>
            <option value="classic" disabled>Classic（暂未恢复）</option>
          </select>
          <button
            type="button"
            onClick={handleCreateProject}
            disabled={creating}
            className="h-10 px-4 bg-accent text-white text-sm font-semibold disabled:opacity-50"
          >
            {creating ? '创建中...' : '创建项目'}
          </button>
        </div>

        <div className="mt-6 flex items-center gap-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="按项目名或 ID 搜索"
            className="h-10 px-3 border border-border bg-background text-sm w-full md:w-80"
          />
          <button
            type="button"
            onClick={loadProjects}
            disabled={loading}
            className="h-10 px-4 border border-border text-sm disabled:opacity-50"
          >
            {loading ? '刷新中...' : '刷新'}
          </button>
        </div>

        <div className="mt-4 text-sm text-muted-foreground">
          共 {filteredProjects.length} 个项目
        </div>

        <div className="mt-4 space-y-3">
          {filteredProjects.length === 0 && (
            <div className="border border-dashed border-border p-6 text-sm text-muted-foreground">
              {loading ? '正在加载项目...' : '暂无项目，请先创建。'}
            </div>
          )}

          {filteredProjects.map((project) => (
            <article key={project.id} className="border border-border p-4 bg-background">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold truncate">{project.name}</h3>
                  <div className="mt-1 text-xs text-muted-foreground break-all">{project.id}</div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    <span className="px-2 py-1 border border-border">模式: {project.workflow_mode || 'seedance'}</span>
                    <span className="px-2 py-1 border border-border">步骤: {project.current_step || 1}</span>
                    <span className="px-2 py-1 border border-border">更新: {formatDate(project.updated_at)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenProject(project)}
                    disabled={openingProjectId != null || deletingProjectId === project.id}
                    className="h-9 px-4 bg-accent text-white text-sm font-semibold disabled:opacity-50"
                  >
                    {openingProjectId === project.id ? '进入中...' : '继续'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProject(project)}
                    disabled={deletingProjectId != null || openingProjectId === project.id}
                    className="h-9 px-4 border border-red-300 text-red-600 text-sm disabled:opacity-50"
                  >
                    {deletingProjectId === project.id ? '删除中...' : '删除'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
