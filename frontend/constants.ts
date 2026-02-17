/**
 * 前端常量
 */

import type { AppState, ClassicState, SD2State, StepConfig, WorkflowMode } from './types';

/** 即梦 AI 网页版地址（原 Seedance） */
export const JIMENG_URL = 'https://jimeng.jianying.com/';

/** 经典模式步骤 */
export const CLASSIC_STEPS: StepConfig[] = [
  { id: 1, title: '上传产品', description: '上传产品图片，可选填写产品介绍和目标客群' },
  { id: 2, title: '商品分析', description: 'AI 分析产品特点，生成营销文案' },
  { id: 3, title: '人物形象', description: '生成最适合推广产品的 UGC 人物形象' },
  { id: 4, title: '剧本设计', description: 'AI 策划广告剧本（剧情 + 场景 + 视觉设定）' },
  { id: 5, title: '九宫格', description: '将剧本转换为分镜提示词并生成九宫格图片' },
  { id: 6, title: '首尾帧', description: '从九宫格中选择或调试首尾帧' },
  { id: 7, title: '视频生成', description: '使用首帧或首尾帧生成视频' },
  { id: 8, title: '导出草稿', description: '打包导出到剪映草稿目录' },
];

/** Seedance/即梦 模式步骤（旧 5 步，保留供 classic 恢复用） */
export const SEEDANCE_STEPS_LEGACY: StepConfig[] = [
  { id: 1, title: '上传素材', description: '上传商品图 + 客群 + 形象图(可选)' },
  { id: 2, title: '内容构思', description: '上传对标视频 或 AI 创作脚本' },
  { id: 3, title: '策略简报', description: '确认脚本/策略，生成 SD2 提示词' },
  { id: 4, title: '分镜指令', description: '生成纯文字分镜、复制素材、跳转即梦' },
  { id: 5, title: '导出草稿', description: '打包导出到剪映草稿目录' },
];

/** 裂变极速模式：三步流程（输入 → 评估筛选 → 结果） */
export const FISSION_STEPS: StepConfig[] = [
  { id: 1, title: '上传与配置', description: '商品图 + 客群种子 + AI 联想 + 笛卡尔积预览' },
  { id: 2, title: '评估筛选', description: '变体预评估打分、分组排序、用户筛选' },
  { id: 3, title: '结果总览', description: '变体策略简报、分镜指令' },
];

/** 默认步骤：裂变极速（2 步） */
export const SEEDANCE_STEPS = FISSION_STEPS;
export const STEPS = FISSION_STEPS;

/** 根据模式获取步骤列表 */
export function getSteps(mode: WorkflowMode): StepConfig[] {
  return mode === 'seedance' ? FISSION_STEPS : CLASSIC_STEPS;
}

/** 经典模式默认状态 */
export const DEFAULT_CLASSIC: ClassicState = {
  analysis: null,
  persona: null,
  personaImage: null,
  personaImageApproved: false,
  storyDesign: null,
  storyApproved: false,
  grid: null,
  gridApproved: false,
  videoMode: 'start_only',
  videoTasks: [],
  draftPath: null,
  exportStatus: 'idle',
};

/** Seedance/即梦 模式默认状态 */
export const DEFAULT_SD2: SD2State = {};

/** 应用初始状态 */
export const INITIAL_STATE: AppState = {
  step: 0,
  projectId: null,
  projectName: undefined,
  workflowMode: 'seedance',
  productImage: null,
  productName: undefined,
  productInfo: '',
  targetAudience: '',
  campaignView: null,
  campaignId: null,
  classic: DEFAULT_CLASSIC,
  sd2: DEFAULT_SD2,
};
