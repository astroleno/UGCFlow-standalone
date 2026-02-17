/**
 * UGC 工作流类型定义
 */

// ==================== 工作流模式 ====================

/** 工作流模式：经典模式（九宫格+I2V）| Seedance 快速模式 */
export type WorkflowMode = 'classic' | 'seedance';

/**
 * Video Parse Shot（对标视频解析 - 单镜头，v2 时间轴联动）
 * 每个 shot 挂载 beat/情绪/镜头/实体/对白/画质，与时间码联动
 */
export interface VideoParseShot {
  shot_id: number;
  timecode?: { start_sec: number; end_sec: number; duration_sec: number };
  cut_type?: string;
  beat?: string;
  emotion_energy?: string;
  camera_form?: string;
  camera_movement?: string;
  shot_size?: string;
  entities?: Record<string, unknown>;
  dialogue?: { source?: string; language_guess?: string; snippet?: string | null };
  quality?: string;
  visual_defects?: string[];
  description?: string;
}

/**
 * Video Parse 解析结果（兼容旧版平铺 schema 与新版 shots 时间轴）
 */
export interface VideoParse {
  content_type?: string;
  brand_tone_input?: string;
  duration_sec?: number;
  duration_hint_sec?: string;
  phone_look_enabled?: boolean;
  aspect_ratio_guess?: string;
  cut_density?: string;
  camera_forms?: string[];
  audio_shape?: string;
  readable_text?: string;
  readable_text_regions?: string[];
  quality_assessment?: string;  // 旧版
  global_quality?: string;      // 新版
  visual_defects?: string[];
  hard_facts?: string[];
  unknowns?: string[];
  total_shots?: number;
  beat_sequence?: string[];
  defective_shot_ids?: number[];
  defective_segments?: Array<{ timecode?: string; defects?: string[] }>;  // 旧版
  shots?: VideoParseShot[];     // 新版 shots 时间轴
}

/**
 * Step 4 提示词生成模式：九宫格图片分镜（固定 9 shot）| 纯文字分镜（动态 shot）
 */
export type SD2PromptMode = 'grid' | 'text';

/** Seedance 模式状态（方案 C 分离存储：独立命名空间，切换模式不互相覆盖） */
export interface SD2State {
  referenceVideo?: string | null;      // 对标视频 URL
  referenceMeta?: { duration: number; type: string } | null;
  videoParse?: VideoParse | Record<string, unknown> | null;
  vlmFpsUsed?: number;                 // VLM 分析时使用的帧率（Gemini 视觉采样，非 ffmpeg）
  ugcIdea?: { topic: string; script: string; visual_cues: string[] } | null;
  strategyBrief?: Record<string, unknown> | null;
  sd2Prompt?: string | null;
  /** Step 4 路由：grid=九宫格图片分镜（9-shot），text=纯文字分镜（动态 shot） */
  promptMode?: SD2PromptMode;
  storyboard?: {
    blocks: Array<{ block_id: string; shot_view: unknown[]; video_view: string }>;
    total_shot_count?: number;  // grid 模式固定 9，text 模式动态
  } | null;
  /** 九宫格路线：每个 block 生成的 grid 图片 URL，key 为 block_id */
  gridImages?: Record<string, string>;
  shortcutMode?: boolean;  // ≤15s 直出模式，跳过分镜
  draftPath?: string | null;           // Seedance 导出草稿路径
  exportStatus?: 'idle' | 'exporting' | 'completed' | 'failed';  // Seedance 导出状态
}

// ==================== 产品相关 ====================

/** 裂变建议项 */
export interface FissionSuggestionItem {
  value: string;
  confidence: number;
  reason: string;
}

/** 裂变建议 */
export interface FissionSuggestions {
  audiences: FissionSuggestionItem[];
  scenes: FissionSuggestionItem[];
  tones: FissionSuggestionItem[];
}

/** 产品分析结果 */
export interface ProductAnalysis {
  product_name: string;
  category: string;
  appearance: string; // 产品外观描述，用于图片生成
  core_features: string[];
  unique_selling_points: string[];
  target_audience: {
    age_range: string;
    gender: string;
    lifestyle: string;
  };
  usage_scenarios: string[];
  marketing_copy: {
    headline: string;
    description: string;
    slogan: string;
  };
  /** 裂变预填建议（可选，商品分析后自动生成） */
  fission_suggestions?: FissionSuggestions;
}

/** 平台预设 */
export interface PlatformPreset {
  id: string;
  name: string;
  aspectRatio: string;
}

/** 裂变配置 */
export interface FissionConfig {
  audiences: string[];
  scenes: (string | null)[];
  tones: (string | null)[];
  templateIds: (string | null)[];
  platforms: string[];
  regions: string[];
  durationTarget?: number | null;
}

// ==================== 人物形象相关 ====================

/** 人物形象 */
export interface Persona {
  persona: {
    name: string;
    age: number;
    gender: string;
    location: string;
    occupation: string;
  };
  appearance: {
    general: string;
    hair: string;
    clothing: string;
    signature: string;
  };
  personality: {
    traits: string[];
    demeanor: string;
    communication: string;
  };
  lifestyle: {
    hobbies: string[];
    values: string[];
    pain_points: string[];
    home_environment: string;
  };
  credibility: string;
  image_prompt: string; // 用于生成人物图片的提示词
}

// ==================== 剧本设计相关 ====================

/** 场景设定 */
export interface SceneSetting {
  concept: string;           // 场景主题名称
  location: string;          // 具体地点描述
  time_and_lighting: string; // 时间与光线
  color_palette: string;     // 色调方案
  atmosphere_keywords: string[]; // 氛围关键词（英文）
  key_props: string[];       // 关键道具
}

/** 叙事结构 */
export interface Narrative {
  arc_summary: string;   // 叙事弧线简述
  emotion_flow: string;  // 情绪线
  total_shots: number;   // 总分镜数
}

/** 分镜编排（单个分镜） */
export interface StoryShot {
  shot_id: string;           // 分镜 ID（shot01, shot02...）
  narrative_beat: string;    // 叙事节拍（发现/使用/展示...）
  scene_description: string; // 场景描述
  framing: string;           // 景别（特写/近景/中景/全景）
  subject_action: string;    // 主体动作
  emotion: string;           // 情绪
  product_interaction: string; // 产品交互
  visual_focus: string;      // 视觉重点
  duration_hint: string;     // 建议时长（如 "5s"）
}

/** 剧本设计（StoryDesigner 输出） */
export interface StoryDesign {
  scene_setting: SceneSetting;  // 场景设定
  narrative: Narrative;         // 叙事结构
  shots: StoryShot[];           // 分镜编排
}

// ==================== 九宫格相关 ====================

/** 九宫格帧 */
export interface GridFrame {
  index: number;        // 0-8（位置）
  versionId: string;    // 来自哪个版本的九宫格
  versionIndex: number; // 版本索引（0, 1, 2）
  imageUrl: string;     // 裁剪后的单帧图片 URL
  prompt?: string;      // 该帧对应的提示词（用于重试）
}

/** 九宫格版本 */
export interface GridVersion {
  id: string;           // 版本 ID
  gridUrl: string;      // 完整九宫格图片 URL
  prompt: string;       // 生成提示词
  createdAt: number;    // 创建时间戳
}

/** 选中帧信息 */
export interface SelectedFrame {
  position: number;     // 位置索引（0-8）
  versionIndex: number; // 版本索引（0, 1, 2）
}

/** 评分结果 */
export interface ScoreResult {
  position: number;
  evaluations: Array<{
    versionIndex: number;
    scores: { prompt: number; product: number; consistency: number; expression: number; technical: number };
    total: number;
    brief: string;
  }>;
  recommendation: number;
  reason: string;
}

/** 九宫格状态 */
export interface GridState {
  versions: GridVersion[];  // 多个版本的九宫格（1-3个）
  framesByPosition: GridFrame[][]; // 每个位置（0-8）的多个候选帧 [position][versionIndex]
  startFrame: SelectedFrame | null;  // 选中的首帧（从位置0的3个候选中选1个）
  endFrame: SelectedFrame | null;     // 选中的尾帧（从位置8的3个候选中选1个）
  scores?: { [position: number]: ScoreResult }; // 评分结果，按位置索引
}

// ==================== 视频相关 ====================

/** 视频生成模式 */
export type VideoMode = 'start_only' | 'start_end';

/** 视频任务状态（按位置索引） */
export interface VideoTaskState {
  status: 'pending' | 'running' | 'completed' | 'error';
  url?: string;
  error?: string;
  progress?: number;
  taskId?: string; // TaskQueue 的任务ID
  provider?: string; // 'yunwu' | 'apimart'
  videoPrompt?: string; // 视频提示词
}

/** 视频任务（兼容旧版本） */
export interface VideoTask {
  taskId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  videoUrl?: string;
  error?: string;
  progress?: number;
  provider?: string; // 'yunwu' | 'apimart'
}

/** 经典模式专用状态（方案 C 分离存储：独立命名空间，切换模式不互相覆盖） */
export interface ClassicState {
  analysis: ProductAnalysis | null;
  persona: Persona | null;
  personaImage: string | null;
  personaImageApproved: boolean;
  storyDesign: StoryDesign | null;
  storyApproved: boolean;
  grid: GridState | null;
  gridApproved: boolean;
  videoMode: VideoMode;
  videoTasks: VideoTask[];
  videoTaskStates?: { [position: number]: VideoTaskState };
  videoUrls?: string[];
  videoPrompts?: { [position: number]: string };
  draftPath: string | null;
  exportStatus: 'idle' | 'exporting' | 'completed' | 'failed';
}

// ==================== 应用状态 ====================

/** 裂变批次视图：输入 | 进度 | 结果 */
export type CampaignView = 'input' | 'progress' | 'result';

/** 应用全局状态（方案 C：classic / sd2 分离存储，切换模式时互不覆盖） */
export interface AppState {
  step: number;                    // 当前步骤 (0-8)
  projectId: string | null;       // 项目ID
  projectName?: string;           // 项目名称（创建时填写，上传时传给后端）
  workflowMode?: WorkflowMode;     // 工作流模式：classic | seedance

  // 跨模式共享（Step 1 上传）
  productImage: string | null;     // 产品图 URL/Base64
  productName?: string;            // 产品名称（可选）
  productInfo: string;             // 产品介绍（可选）
  targetAudience: string;          // 用户输入的目标客群

  /** 裂变批次模式：非 null 时显示裂变流程（输入→进度→结果） */
  campaignView?: CampaignView | null;
  /** 裂变批次 ID（进度/结果页使用） */
  campaignId?: string | null;

  /** 经典模式专用（分析/人物/剧本/九宫格/视频/导出） */
  classic?: ClassicState;
  /** Seedance 模式专用（对标解析/策略/分镜/导出） */
  sd2?: SD2State;
}

/** 步骤定义 */
export interface StepConfig {
  id: number;
  title: string;
  description: string;
  icon?: string;
}

// ==================== 项目管理相关 ====================

/** 项目对象 */
export interface Project {
  id: string;
  name: string;
  status: 'active' | 'archived' | 'deleted';
  product_image_path: string | null;
  product_info: string | null;
  target_audience: string | null;
  current_step: number;
  workflow_mode?: 'classic' | 'seedance' | null;  // 工作流模式：经典 | SD 快速
  created_at: number;
  updated_at: number;
  /** 裂变：变体总数（>0 表示裂变项目） */
  total_variants?: number;
  /** 裂变：Pipeline 状态 */
  pipeline_status?: string | null;
}

/** 任务对象 */
export interface Task {
  id: string;
  project_id: string;
  type: 'video' | 'image' | 'analysis' | 'persona';
  status: 'pending' | 'running' | 'completed' | 'failed' | 'interrupted' | 'stalled';
  provider: string | null;
  external_id: string | null;
  params: any;
  result: any;
  error: string | null;
  progress: number;
  priority: number;
  retry_count: number;
  max_retries: number;
  created_at: number;
  started_at: number | null;
  updated_at: number;
  completed_at: number | null;
}
