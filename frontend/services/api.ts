/**
 * UGC Flow 前端 API 服务层
 */

import {
  ProductAnalysis,
  Persona,
  GridState,
  VideoTask,
  Project,
  Task
} from '../types';

const API_BASE = '/api';
const REQUEST_TIMEOUT = 300000; // 5分钟（视频解析等长耗时请求）

async function apiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });

    clearTimeout(timeoutId);

    const text = await response.text();

    let result: unknown;
    try {
      result = text ? JSON.parse(text) : null;
    } catch {
      if (text.trimStart().startsWith('<') || text.includes('<!DOCTYPE')) {
        throw new Error(
          'API 返回了 HTML 而非 JSON，请确保后端服务已启动。' +
          '若使用 npm run:all / npm run dev:all，请检查控制台确认后端端口。'
        );
      }
      throw new Error(`API 响应格式错误: ${text.slice(0, 100)}`);
    }

    if (!response.ok) {
      throw new Error((result as { error?: string })?.error || `HTTP ${response.status}`);
    }

    return result as T;
  } catch (err: unknown) {
    clearTimeout(timeoutId);

    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('请求超时，请稍后重试');
    }

    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error('网络连接失败，请检查后端服务是否启动');
    }

    throw err;
  }
}

export const api = {
  /**
   * Step 1: 上传产品图（同时附带产品介绍、目标人群、项目名称、工作流模式）
   */
  upload: async (
    file: File,
    productInfo?: string,
    targetAudience?: string,
    projectName?: string,
    projectId?: string,
    workflowMode?: 'classic' | 'seedance',
    productName?: string
  ): Promise<{ projectId: string; imageUrl: string; imageBase64: string }> => {
    const formData = new FormData();
    formData.append('image', file);
    if (productInfo) formData.append('productInfo', productInfo);
    if (productName) formData.append('productName', productName);
    if (targetAudience) formData.append('targetAudience', targetAudience);
    if (projectName) formData.append('name', projectName);
    if (projectId) formData.append('projectId', projectId);
    if (workflowMode) formData.append('workflowMode', workflowMode);

    const response = await fetch(`${API_BASE}/upload`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || '上传失败');
    }

    return response.json();
  },

  /**
   * Step 2: 商品分析（仅商品信息，目标客群在裂变矩阵单独配置）
   */
  analyze: async (projectId: string, productInfo?: string): Promise<{ analysis: ProductAnalysis }> => {
    return apiRequest('/analyze', {
      method: 'POST',
      body: JSON.stringify({ projectId, productInfo }),
    });
  },

  /**
   * Step 3: 生成人物形象
   */
  generatePersona: async (projectId: string): Promise<{ persona: Persona }> => {
    return apiRequest('/persona', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });
  },

  /**
   * Step 3: 生成人物形象图片
   */
  generatePersonaImage: async (projectId: string): Promise<{ imageUrl: string; imageBase64: string }> => {
    return apiRequest('/persona/image', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });
  },

  /**
   * Step 4: 生成剧本设计（StoryDesigner - 剧情 + 场景 + 视觉设定）
   */
  generateStoryDesign: async (projectId: string): Promise<{
    storyDesign: {
      scene_setting: {
        concept: string;
        location: string;
        time_and_lighting: string;
        color_palette: string;
        atmosphere_keywords: string[];
        key_props: string[];
      };
      narrative: {
        arc_summary: string;
        emotion_flow: string;
        total_shots: number;
      };
      shots: Array<{
        shot_id: string;
        narrative_beat: string;
        scene_description: string;
        framing: string;
        subject_action: string;
        emotion: string;
        product_interaction: string;
        visual_focus: string;
        duration_hint: string;
      }>;
    };
    message: string;
  }> => {
    return apiRequest('/story', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });
  },

  /**
   * Step 4: 重新生成剧本设计（用户不满意时重试）
   */
  retryStoryDesign: async (projectId: string): Promise<{
    storyDesign: Record<string, unknown>;
    message: string;
  }> => {
    return apiRequest('/story/retry', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });
  },

  /**
   * Step 5: 生成九宫格（支持多版本）
   */
  generateGrid: async (projectId: string, versionCount: number = 1): Promise<{
    versions: Array<{ id: string; gridUrl: string; prompt: string; createdAt: number }>;
    message: string;
  }> => {
    return apiRequest('/grid', {
      method: 'POST',
      body: JSON.stringify({ projectId, versionCount }),
    });
  },

  /**
   * Step 5: 重新生成九宫格（使用修改后的提示词）
   */
  regenerateGrid: async (projectId: string, prompt: string): Promise<{
    gridUrl: string;
    prompt: string;
  }> => {
    // 这个需要调用图片生成 API，暂时复用 generateGrid
    return apiRequest('/grid/regenerate', {
      method: 'POST',
      body: JSON.stringify({ projectId, prompt }),
    });
  },

  /**
   * Step 5: 裁剪所有版本的九宫格（每个位置有多个候选帧）
   */
  /**
   * 拼合选中的帧为完整的九宫格图片
   */
  combineGrid: async (projectId: string, frames: Array<{ position: number, versionIndex: number, imageUrl: string }>): Promise<{
    outputPath: string;
    outputUrl: string;
    width: number;
    height: number;
  }> => {
    return apiRequest('/grid/combine', {
      method: 'POST',
      body: JSON.stringify({ projectId, frames }),
    });
  },

  splitGrid: async (projectId: string, versionIds?: string[]): Promise<{
    framesByPosition: Array<Array<{ index: number; versionId: string; versionIndex: number; imageUrl: string; prompt?: string }>>;
    versions: Array<{ id: string; gridUrl: string; prompt: string; createdAt: number; versionIndex: number }>;
  }> => {
    return apiRequest('/grid/split', {
      method: 'POST',
      body: JSON.stringify({ projectId, versionIds }),
    });
  },

  /**
   * Step 6: 生成视频
   */
  generateVideo: async (
    projectId: string,
    image: string,
    prompt: string,
    aspectRatio?: string,
    provider?: string,
    imageHost?: string
  ): Promise<{ taskId: string; status: string; provider: string }> => {
    return apiRequest('/video/generate', {
      method: 'POST',
      body: JSON.stringify({ projectId, image, prompt, aspectRatio, provider, imageHost }),
    });
  },

  /**
   * 获取可用的图床选项
   */
  getImageHosts: async (): Promise<{ yunwu: boolean; imagekit: boolean; default: string }> => {
    return apiRequest('/video/image-hosts');
  },

  /**
   * Step 5: 对某个位置的多个候选帧进行评分
   */
  scoreFrames: async (
    projectId: string,
    position: number,
    imageUrls: string[]
  ): Promise<{
    position: number;
    evaluations: Array<{
      versionIndex: number;
      scores: { prompt: number; product: number; consistency: number; expression: number; technical: number };
      total: number;
      brief: string;
    }>;
    recommendation: number;
    reason: string;
  }> => {
    return apiRequest('/score/frames', {
      method: 'POST',
      body: JSON.stringify({ projectId, position, imageUrls }),
    });
  },

  /**
   * Step 6: 查询视频状态
   */
  getVideoStatus: async (taskId: string, projectId?: string): Promise<VideoTask> => {
    const params = new URLSearchParams();
    params.append('taskId', taskId);
    if (projectId) params.append('projectId', projectId);
    return apiRequest(`/video/status?${params.toString()}`);
  },

  /**
   * Step 6: 批量生成视频提示词（文本模式 LLM）
   */
  generateVideoPrompts: async (projectId: string, frames: Array<{ position: number; prompt: string }>): Promise<{
    prompts: Array<{ position: number; video_prompt: string }>;
  }> => {
    return apiRequest('/video/generate-prompts', {
      method: 'POST',
      body: JSON.stringify({ projectId, frames }),
    });
  },

  /**
   * Step 6: 批量生成视频（为每个位置生成一个视频）
   */
  generateBatchVideos: async (
    projectId: string,
    positions: number[],
    options?: { modelPrefix?: string; modelSuffix?: string; imageHost?: string }
  ): Promise<{
    taskIds: Array<{ position: number; taskId: string }>;
    message: string;
  }> => {
    return apiRequest('/video/generate-batch', {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        positions,
        modelPrefix: options?.modelPrefix || 'veo3.1',
        modelSuffix: options?.modelSuffix || '',
        imageHost: options?.imageHost || 'yunwu',
      }),
    });
  },

  // ==================== Seedance 2 API ====================

  /**
   * 视频上传 + 预处理
   */
  sd2Preprocess: async (projectId: string, videoFile: File): Promise<{
    success: boolean;
    type: string;
    duration: number;
    originalDuration: number;
    compressed: boolean;
    trimmed: boolean;
    sizeMB: number;
    videoUrl: string;
  }> => {
    const formData = new FormData();
    formData.append('projectId', projectId);
    formData.append('video', videoFile);

    const response = await fetch(`${API_BASE}/sd2/preprocess`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || '预处理失败');
    }
    return response.json();
  },

  /**
   * 对标视频解析
   */
  sd2VideoParse: async (
    projectId: string,
    videoFps?: number
  ): Promise<{ success: boolean; videoParse: Record<string, unknown>; vlmFpsUsed?: number }> => {
    return apiRequest('/sd2/video-parse', {
      method: 'POST',
      body: JSON.stringify({ projectId, videoFps }),
    });
  },

  /**
   * UGC 创意生成（无视频时）
   */
  sd2UGCIdea: async (projectId: string): Promise<{ success: boolean; topic: string; script: string; visual_cues: string[] }> => {
    return apiRequest('/sd2/ugc-idea', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });
  },

  /**
   * 策略简报生成
   */
  sd2StrategyBrief: async (
    projectId: string,
    params?: { videoParse?: Record<string, unknown>; ugcScript?: Record<string, unknown> }
  ): Promise<{ success: boolean; strategyBrief: Record<string, unknown> }> => {
    return apiRequest('/sd2/strategy-brief', {
      method: 'POST',
      body: JSON.stringify({ projectId, ...params }),
    });
  },

  /**
   * 分镜指令生成
   * @param mode - 'grid' 九宫格（9-shot）| 'text' 纯文字（动态 shot）
   */
  sd2Storyboard: async (
    projectId: string,
    mode?: 'grid' | 'text'
  ): Promise<{
    success: boolean;
    blocks: Array<{ block_id: string; shot_view: unknown[]; video_view: string }>;
    total_shot_count: number;
  }> => {
    return apiRequest('/sd2/storyboard', {
      method: 'POST',
      body: JSON.stringify({ projectId, mode: mode || 'grid' }),
    });
  },

  /**
   * 九宫格路线：根据 block 的 shot_view 生成 grid 图片
   */
  sd2GridImage: async (
    projectId: string,
    blockId: string
  ): Promise<{ success: boolean; imageUrl: string }> => {
    return apiRequest('/sd2/grid-image', {
      method: 'POST',
      body: JSON.stringify({ projectId, blockId }),
    });
  },

  /**
   * Step 7: 导出草稿
   */
  exportDraft: async (projectId: string, customPath?: string, createZip?: boolean): Promise<{
    draftId: string;
    draftPath: string;
    zipPath: string | null;
    videoCount: number;
  }> => {
    return apiRequest('/draft/export', {
      method: 'POST',
      body: JSON.stringify({ projectId, customPath, createZip }),
    });
  },

  // ==================== 项目管理 API ====================

  /**
   * 创建草稿项目（仅命名，无图片）— 命名后立即保存到数据库
   * @param name - 项目名称
   * @param workflowMode - 工作流模式：classic | seedance
   */
  createDraftProject: async (name: string, workflowMode?: 'classic' | 'seedance'): Promise<{ projectId: string; name: string }> => {
    return apiRequest('/projects/create-draft', {
      method: 'POST',
      body: JSON.stringify({ name, workflowMode: workflowMode || 'seedance' }),
    });
  },

  /**
   * 更新项目用户输入（productInfo、targetAudience、workflowMode）— 点击继续时同步，供下游 SD2 使用
   * 通过 PUT /projects/:id 传入，服务端会写入 user_input.json 并推断 preferredLanguage
   */
  updateUserInput: async (
    projectId: string,
    data: { productName?: string; productInfo?: string; targetAudience?: string; workflowMode?: 'classic' | 'seedance' }
  ): Promise<Record<string, unknown>> => {
    return apiRequest(`/projects/${projectId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  /**
   * 读取项目完整状态（用于断点续传、恢复编辑）
   */
  loadProject: async (projectId: string): Promise<{
    projectId: string;
    project: Record<string, unknown>;
    productImageUrl: string | null;
    productName?: string;
    productInfo: string;
    targetAudience: string;
    projectName: string;
    sd2?: Record<string, unknown>;
    workflowMode: 'classic' | 'seedance';
    currentStep: number;
  }> => {
    return apiRequest(`/projects/${projectId}/load`);
  },

  /**
   * 获取项目列表
   */
  getProjects: async (filters?: { status?: string; page?: number; limit?: number }): Promise<{
    projects: Project[];
    total: number;
    page: number;
    limit: number;
  }> => {
    const params = new URLSearchParams();
    if (filters?.status) params.append('status', filters.status);
    if (filters?.page) params.append('page', filters.page.toString());
    if (filters?.limit) params.append('limit', filters.limit.toString());

    return apiRequest(`/projects?${params.toString()}`);
  },

  /**
   * 获取项目详情（包含任务列表和统计）
   */
  getProject: async (id: string): Promise<{
    project: Project;
    tasks: Task[];
    stats: {
      total: number;
      pending: number;
      running: number;
      completed: number;
      failed: number;
    };
  }> => {
    return apiRequest(`/projects/${id}`);
  },

  /**
   * 更新项目
   */
  updateProject: async (id: string, data: { name?: string; status?: string }): Promise<Project> => {
    return apiRequest(`/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  /**
   * 删除项目
   */
  deleteProject: async (id: string, hard: boolean = false): Promise<{
    deleted?: boolean;
    freedBytes?: number;
    deletedTasksCount?: number;
  } | Project> => {
    const url = hard ? `/projects/${id}?hard=true` : `/projects/${id}`;
    return apiRequest(url, {
      method: 'DELETE',
    });
  },

  /**
   * 获取项目任务列表
   */
  getProjectTasks: async (id: string, filters?: { status?: string; type?: string }): Promise<{
    tasks: Task[];
  }> => {
    const params = new URLSearchParams();
    if (filters?.status) params.append('status', filters.status);
    if (filters?.type) params.append('type', filters.type);

    return apiRequest(`/projects/${id}/tasks?${params.toString()}`);
  },

  /**
   * 恢复项目到上次工作步骤
   */
  resumeProject: async (id: string): Promise<{
    projectId: string;
    currentStep: number;
    project: Project;
  }> => {
    return apiRequest(`/projects/${id}/resume`, {
      method: 'POST',
    });
  },

  // ==================== 裂变 Fission（project 驱动） ====================

  /** 商品分析 + 裂变预填建议（一步完成，自动触发） */
  analyzeAndSuggest: async (
    productImage: File,
    productInfo?: string
  ): Promise<{ analysis: ProductAnalysis }> => {
    const formData = new FormData();
    formData.append('productImage', productImage);
    if (productInfo) formData.append('productInfo', productInfo);

    const res = await fetch(`${API_BASE}/fission/analyze-and-suggest`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '商品分析失败');
    }
    return res.json();
  },

  /** AI 联想扩展：种子 → N 个建议（客群/场景/调性） */
  suggestFission: async (data: {
    productAnalysis?: unknown;
    seeds: string[];
    count?: number;
    dimension?: 'audience' | 'scene' | 'tone';
    platforms?: string[];
    regions?: string[];
  }): Promise<{ suggestions: Array<{ tag: string; detail: string }> }> => {
    return apiRequest('/fission/suggest', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /** 启动裂变 Pipeline（项目需已上传商品图） */
  startPipeline: async (
    projectId: string,
    fissionConfig: {
      audiences: string[];
      scenes?: (string | null)[];
      tones?: (string | null)[];
      templateIds?: (string | null)[];
      platforms?: string[];
      regions?: string[];
      durationTarget?: number;
      audienceDetails?: Record<string, string>;
      sceneDetails?: Record<string, string>;
      toneDetails?: Record<string, string>;
    }
  ): Promise<{ projectId: string; totalVariants: number; status: string }> => {
    return apiRequest(`/projects/${projectId}/start-pipeline`, {
      method: 'POST',
      body: JSON.stringify({ fissionConfig }),
    });
  },

  /** 获取商品分析结果（若已存在，用于联想时传入） */
  getProductAnalysis: async (projectId: string): Promise<{ analysis: ProductAnalysis } | null> => {
    try {
      return await apiRequest(`/projects/${projectId}/product-analysis`);
    } catch {
      return null;
    }
  },

  /** 保存用户编辑后的商品分析结果 */
  saveProductAnalysis: async (projectId: string, analysis: ProductAnalysis): Promise<{ success: boolean }> => {
    return apiRequest(`/projects/${projectId}/product-analysis`, {
      method: 'PUT',
      body: JSON.stringify({ analysis }),
    });
  },

  /** 保存裂变草稿（客群/场景/调性等），刷新后不丢失 */
  saveFissionDraft: async (
    projectId: string,
    fissionConfig: {
      audiences: string[];
      scenes?: (string | null)[];
      tones?: (string | null)[];
      templateIds?: (string | null)[];
      platforms?: string[];
      regions?: string[];
      audienceDetails?: Record<string, string>;
      sceneDetails?: Record<string, string>;
      toneDetails?: Record<string, string>;
    }
  ): Promise<{ success: boolean }> => {
    return apiRequest(`/projects/${projectId}/fission-draft`, {
      method: 'PUT',
      body: JSON.stringify({ fissionConfig }),
    });
  },

  /** 获取项目变体列表（含 pipeline 状态） */
  getVariants: async (projectId: string): Promise<{
    variants: Array<{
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
    }>;
    project: { pipeline_status: string | null; total_variants: number; completed_variants: number };
  }> => {
    return apiRequest(`/projects/${projectId}/variants`);
  },

  cancelPipeline: async (projectId: string): Promise<{ success: boolean }> => {
    return apiRequest(`/projects/${projectId}/cancel`, { method: 'POST' });
  },

  retryVariant: async (projectId: string, variantId: string): Promise<{ success: boolean }> => {
    return apiRequest(`/projects/${projectId}/variants/${variantId}/retry`, { method: 'POST' });
  },

  retryFailedVariants: async (projectId: string): Promise<{ success: boolean; retryCount: number }> => {
    return apiRequest(`/projects/${projectId}/retry-failed`, { method: 'POST' });
  },

  deleteVariant: async (projectId: string, variantId: string): Promise<{ success: boolean }> => {
    return apiRequest(`/projects/${projectId}/variants/${variantId}`, { method: 'DELETE' });
  },

  /** 获取模板列表 */
  getTemplates: async (params?: { page?: number; limit?: number }): Promise<{
    templates: Array<{ id: string; name: string; duration_sec?: number; tags?: string[] }>;
    total: number;
  }> => {
    const q = new URLSearchParams();
    if (params?.page) q.append('page', String(params.page));
    if (params?.limit) q.append('limit', String(params.limit));
    return apiRequest(`/templates?${q.toString()}`);
  },

  /** 兼容 CampaignInput：上传商品图 + 启动 Pipeline（一步完成） */
  createCampaign: async (data: {
    name?: string;
    productImage: File;
    productInfo?: string;
    audiences: string[];
    scenes?: string[];
    tones?: string[];
    templateIds?: string[];
    platforms?: string[];
    regions?: string[];
    durationTarget?: number;
    audienceDetails?: Record<string, string>;
    sceneDetails?: Record<string, string>;
    toneDetails?: Record<string, string>;
  }): Promise<{ campaignId: string; name: string; totalVariants: number; status: string }> => {
    const formData = new FormData();
    formData.append('productImage', data.productImage);
    if (data.name) formData.append('name', data.name);
    if (data.productInfo) formData.append('productInfo', data.productInfo);
    formData.append('audiences', JSON.stringify(data.audiences));
    formData.append('scenes', JSON.stringify(data.scenes || [null]));
    formData.append('tones', JSON.stringify(data.tones || [null]));
    formData.append('templateIds', JSON.stringify(data.templateIds || [null]));
    formData.append('platforms', JSON.stringify(data.platforms || ['']));
    formData.append('regions', JSON.stringify(data.regions || ['']));
    if (data.durationTarget != null) formData.append('durationTarget', String(data.durationTarget));
    if (data.audienceDetails && Object.keys(data.audienceDetails).length > 0) formData.append('audienceDetails', JSON.stringify(data.audienceDetails));
    if (data.sceneDetails && Object.keys(data.sceneDetails).length > 0) formData.append('sceneDetails', JSON.stringify(data.sceneDetails));
    if (data.toneDetails && Object.keys(data.toneDetails).length > 0) formData.append('toneDetails', JSON.stringify(data.toneDetails));

    const res = await fetch(`${API_BASE}/fission/start-with-upload`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '创建批次失败');
    }
    const json = await res.json();
    return { ...json, campaignId: json.projectId };
  },

  /** 兼容 CampaignProgress/CampaignResult：获取变体（projectId 即 campaignId） */
  getCampaign: async (projectId: string): Promise<{
    id: string;
    name: string;
    status: string;
    total_variants: number;
    completed_variants: number;
    fission_config?: { audienceDetails?: Record<string, string>; sceneDetails?: Record<string, string>; toneDetails?: Record<string, string> };
    variants: Array<{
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
    }>;
  }> => {
    const { variants, project } = await apiRequest(`/projects/${projectId}/variants`);
    return {
      id: projectId,
      name: project?.name || '',
      status: project?.pipeline_status || 'completed',
      total_variants: project?.total_variants ?? 0,
      completed_variants: project?.completed_variants ?? 0,
      fission_config: project?.fission_config,
      variants,
    };
  },

  cancelCampaign: async (id: string) => apiRequest(`/projects/${id}/cancel`, { method: 'POST' }),
  retryFailedCampaign: async (id: string) => apiRequest(`/projects/${id}/retry-failed`, { method: 'POST' }),

  /** 变体预评估打分（返回评估结果 + 已保存的勾选 ID + 分级配置，用于恢复） */
  evaluateVariants: async (projectId: string): Promise<{
    evaluations: Array<{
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
    }>;
    /** 已保存的勾选变体 ID，刷新后可恢复 */
    selectedIds?: string[] | null;
    /** 分级策略：A≥a_min, B≥b_min且<a_min, C<b_min */
    tierConfig?: { a_min: number; b_min: number } | null;
    /** 筛选状态：各维度被取消选中的标签 */
    filterState?: Record<string, string[]> | null;
  }> => {
    return apiRequest('/fission/evaluate', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    });
  },

  /** 保存 Step2 分级策略（A/B/C 阈值），防抖调用 */
  saveTierConfig: async (
    projectId: string,
    tierConfig: { a_min: number; b_min: number }
  ): Promise<{ success: boolean }> => {
    return apiRequest('/fission/tier-config', {
      method: 'PUT',
      body: JSON.stringify({ projectId, tierConfig }),
    });
  },

  /** 保存 Step2 勾选 + 筛选状态（防抖调用，刷新后恢复） */
  saveStep2State: async (
    projectId: string,
    selectedIds: string[],
    filterState?: Record<string, string[]>
  ): Promise<{ success: boolean }> => {
    return apiRequest('/fission/evaluation-selection', {
      method: 'PUT',
      body: JSON.stringify({ projectId, selectedIds, filterState }),
    });
  },

  /** 启动选中变体的 Pipeline */
  startSelectedVariants: async (projectId: string, selectedVariantIds: string[]): Promise<{
    status: string;
    selectedCount: number;
  }> => {
    return apiRequest('/fission/start-selected', {
      method: 'POST',
      body: JSON.stringify({ projectId, selectedVariantIds }),
    });
  },
};
