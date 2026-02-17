require('dotenv').config();
const path = require('path');
const os = require('os');

const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const PROMPT_DIR = path.join(ROOT_DIR, 'prompt');
const KNOWLEDGE_DIR = path.join(__dirname, 'knowledge');

// 自动检测剪映草稿路径
const JIANYING_DRAFT_PATH = process.env.JIANYING_DRAFT_PATH || (() => {
  const homeDir = os.homedir();
  if (process.platform === 'darwin') {
    // macOS
    return path.join(homeDir, 'Movies', 'JianyingPro', 'User Data', 'Projects', 'com.lveditor.draft');
  } else if (process.platform === 'win32') {
    // Windows
    return path.join(homeDir, 'AppData', 'Local', 'JianyingPro', 'User Data', 'Projects', 'com.lveditor.draft');
  }
  // 默认回退
  return path.join(homeDir, 'JianyingDrafts');
})();

module.exports = {
  // 服务器配置
  PORT: Number(process.env.PORT) || 3002,
  DEBUG: process.env.DEBUG === 'true',

  // 目录配置
  ROOT_DIR,
  FRONTEND_DIR,
  PUBLIC_DIR,
  PROMPT_DIR,
  KNOWLEDGE_DIR,

  // API Keys
  // 注意: GEMINI_API_KEY 未使用，所有 Gemini 调用都通过云雾 API 进行
  // 统一读取：YUNWU_KEY / YUNWU_API_KEY / YUNWU_API_KEY_UV 任一即可
  YUNWU_BASE: process.env.YUNWU_BASE || 'https://yunwu.ai',
  YUNWU_KEY: process.env.YUNWU_KEY || process.env.YUNWU_API_KEY || process.env.YUNWU_API_KEY_UV || '',
  /** 参考脚本用 ?key= 认证，与 YUNWU_KEY 同源 */
  YUNWU_API_KEY: process.env.YUNWU_API_KEY_UV || process.env.YUNWU_API_KEY || process.env.YUNWU_KEY || '',

  // APIMart API 配置（Veo 3.1 备选方案）
  APIMART_BASE: process.env.APIMART_BASE || 'https://api.apimart.ai',
  APIMART_KEY: process.env.APIMART_KEY || '',

  // ImageKit 配置（用于 APIMart 图片上传，替代 COS）
  IMAGEKIT_PRIVATE_KEY: process.env.IMAGEKIT_PRIVATE_KEY || '',
  IMAGEKIT_PUBLIC_KEY: process.env.IMAGEKIT_PUBLIC_KEY || '',
  IMAGEKIT_URL_ENDPOINT: process.env.IMAGEKIT_URL_ENDPOINT || '',
  IMAGEKIT_ID: process.env.IMAGEKIT_ID || '',

  // 腾讯云 COS 配置（已废弃，使用 ImageKit 替代）
  COS_SECRET_ID: process.env.COS_SECRET_ID || '',
  COS_SECRET_KEY: process.env.COS_SECRET_KEY || '',
  COS_REGION: process.env.COS_REGION || 'ap-shanghai',
  COS_BUCKET: process.env.COS_BUCKET || '',

  // 剪映草稿导出配置
  JIANYING_DRAFT_PATH,
  CUSTOM_EXPORT_PATH: process.env.CUSTOM_EXPORT_PATH || null,

  // 即梦 AI 配置（原 Seedance，可选，当前阶段暂不使用）
  SEEDANCE_BASE: process.env.SEEDANCE_BASE || 'https://jimeng.jianying.com/',
  SEEDANCE_KEY: process.env.SEEDANCE_KEY || '',

  /** 裂变批次配置 */
  CAMPAIGN_VARIANT_CONCURRENCY: Number(process.env.CAMPAIGN_VARIANT_CONCURRENCY) || 8,
  CAMPAIGN_MAX_VARIANTS: Math.max(Number(process.env.CAMPAIGN_MAX_VARIANTS) || 200, 200),
  CAMPAIGN_TOTAL_TIMEOUT: Number(process.env.CAMPAIGN_TOTAL_TIMEOUT) || 30 * 60 * 1000,
  CAMPAIGN_RETENTION_DAYS: Number(process.env.CAMPAIGN_RETENTION_DAYS) || 30,
  CAMPAIGN_ZOMBIE_TIMEOUT_MS: Number(process.env.CAMPAIGN_ZOMBIE_TIMEOUT_MS) || 30 * 60 * 1000,

  /**
   * VLM 视频分析 FPS（Gemini 视觉采样帧率，非 ffmpeg）
   * 参考云雾/参考 MVP：video_metadata.fps，默认 10
   * 见 https://ai.google.dev/gemini-api/docs/video-understanding
   */
  VLM_VIDEO_FPS: process.env.VIDEO_FPS ? parseInt(process.env.VIDEO_FPS, 10) : 10,

  /**
   * Gemini 模型配置
   * - GEMINI_MODEL: VLM 视频解析（parseReferenceVideo），默认 gemini-3-flash-preview
   * - GEMINI_STRATEGY_MODEL: 策略简报（需处理商品图），默认 gemini-3-pro-preview
   * - GEMINI_TEXT_MODEL: 纯文本任务（UGC 创意、分镜），默认 gemini-3-flash-preview
   */
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-3-flash-preview',
  GEMINI_STRATEGY_MODEL: process.env.GEMINI_STRATEGY_MODEL || process.env.GEMINI_MODEL || 'gemini-3-pro-preview',
  GEMINI_TEXT_MODEL: process.env.GEMINI_TEXT_MODEL || process.env.GEMINI_MODEL || 'gemini-3-flash-preview',

  /**
   * 视频解析 VLM 请求超时（毫秒）
   * 包含：上传 8MB 视频 + 云雾解析 20s。上传慢时需 120s+，总设 300s（5分钟）保险
   */
  GEMINI_VIDEO_PARSE_TIMEOUT: process.env.GEMINI_VIDEO_PARSE_TIMEOUT
    ? parseInt(process.env.GEMINI_VIDEO_PARSE_TIMEOUT, 10)
    : 300000,

  /**
   * Seedance 2 提示词路径配置
   * - template: 供 getFilledTemplate() 加载的生产提示词（prompt/sd2/*.md）
   * - designDoc: 设计稿参考（prompt/newflow/*.md），用于开发维护溯源
   */
  // 启动时检查云雾 API 配置（便于排查 .env 未生效问题）
  _yunwuConfigured: (() => {
    const key = process.env.YUNWU_KEY || process.env.YUNWU_API_KEY || process.env.YUNWU_API_KEY_UV || '';
    const ok = !!key;
    const source = process.env.YUNWU_KEY ? 'YUNWU_KEY' : (process.env.YUNWU_API_KEY ? 'YUNWU_API_KEY' : (process.env.YUNWU_API_KEY_UV ? 'YUNWU_API_KEY_UV' : '无'));
    console.log(`[config] 云雾 API: ${ok ? `已配置 (${source})` : '未配置，商品分析/裂变将失败'}`);
    return ok;
  })(),

  SD2_PROMPTS: {
    VIDEO_PARSE: {
      template: 'sd2/1_VideoParse',
      designDoc: 'prompt/newflow/1_VideoParse.md',
    },
    UGCCREATOR: {
      template: 'sd2/1b_UGCCreator',
      designDoc: null, // 无视频时独立生成，无对应 newflow 设计稿
    },
    STRATEGY_BRIEF: {
      template: 'sd2/2_StrategyBrief',
      designDoc: 'prompt/newflow/2_StrategyBrief.md',
    },
    /** 纯文字路线：动态 shot */
    STORYBOARD_TEXT: {
      template: 'sd2/3b_Storyboard_Text',
      designDoc: null,
    },
  },
};
