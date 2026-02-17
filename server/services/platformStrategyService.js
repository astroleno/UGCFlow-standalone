/**
 * 平台差异化策略服务 (platformStrategyService.js)
 * 
 * 根据不同平台特性，提供差异化的内容生成策略。
 * 支持 TikTok / Instagram / YouTube Shorts 等平台。
 */

const path = require('path');
const fs = require('fs').promises;
const config = require('../config');

// 平台配置缓存
const platformCache = new Map();

/**
 * 平台默认配置
 * 当平台知识库文件不存在时使用
 */
const DEFAULT_PLATFORM_CONFIGS = {
  tiktok: {
    name: 'TikTok',
    pace: 'fast',
    hook_window: '1-2s',
    trend_importance: 'critical',
    sound_importance: 'critical',
    visual_style: 'native_raw',
    optimal_length: '15-60s',
    dos: ['使用 trending sounds', '快节奏剪辑', '真实感优于精致感', '前1秒必须有钩子'],
    donts: ['过于精致的画质', '画外音太专业', '节奏慢', '硬广风格'],
    cta: { primary: 'soft', example: '试试看吧，链接在简介', position: 'end' },
    hook: { preferred: ['pattern_interrupt', 'curiosity_gap', 'movement'] },
  },
  instagram: {
    name: 'Instagram Reels',
    pace: 'moderate',
    hook_window: '1-3s',
    trend_importance: 'high',
    sound_importance: 'high',
    visual_style: 'polished_authentic',
    optimal_length: '15-90s',
    dos: ['适度精致的视觉美感', '生活化场景', '展示生活方式'],
    donts: ['过于粗糙', '硬广感强', '忽视视觉美感'],
    cta: { primary: 'soft-medium', example: '感兴趣的姐妹可以去看看', position: 'end_with_pin' },
    hook: { preferred: ['curiosity_gap', 'lifestyle', 'aesthetic'] },
  },
  'youtube-shorts': {
    name: 'YouTube Shorts',
    pace: 'informative',
    hook_window: '2-3s',
    trend_importance: 'medium',
    sound_importance: 'medium',
    visual_style: 'clean_professional',
    optimal_length: '30-60s',
    dos: ['强调内容价值', '清晰的信息传递', '专业但不生硬'],
    donts: ['忽视内容价值', '过于娱乐化', '无实质信息'],
    cta: { primary: 'subscribe_focused', example: '订阅看更多干货', position: 'throughout' },
    hook: { preferred: ['value_preview', 'question', 'curiosity_gap'] },
  },
  xiaohongshu: {
    name: '小红书',
    pace: 'moderate',
    hook_window: '1-3s',
    trend_importance: 'medium',
    sound_importance: 'medium',
    visual_style: 'lifestyle_aesthetic',
    optimal_length: '15-60s',
    dos: ['生活方式展示', '真实体验分享', '种草氛围'],
    donts: ['过度商业化', '忽视真实性'],
    cta: { primary: 'soft', example: '喜欢的姐妹可以试试', position: 'end' },
    hook: { preferred: ['lifestyle', 'curiosity_gap', 'question'] },
  },
};

/**
 * 获取平台配置
 * 
 * @param {string} platform - 平台名称 (tiktok/instagram/youtube-shorts/xiaohongshu)
 * @returns {Object} 平台配置对象
 */
function getPlatformConfig(platform) {
  const key = platform?.toLowerCase().replace(/[^a-z0-9-]/g, '') || 'tiktok';
  return DEFAULT_PLATFORM_CONFIGS[key] || DEFAULT_PLATFORM_CONFIGS.tiktok;
}

/**
 * 加载平台知识库 Markdown 文件
 * 
 * @param {string} platform - 平台名称
 * @returns {Promise<string>} 知识库内容
 */
async function loadPlatformKnowledge(platform) {
  const key = platform?.toLowerCase().replace(/[^a-z0-9-]/g, '') || 'tiktok';
  
  // 检查缓存
  if (platformCache.has(key)) {
    return platformCache.get(key);
  }
  
  const filePath = path.join(config.KNOWLEDGE_DIR, 'platforms', `${key}.md`);
  
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    platformCache.set(key, content);
    return content;
  } catch (err) {
    // 文件不存在，使用默认配置
    const defaultConfig = DEFAULT_PLATFORM_CONFIGS[key];
    if (defaultConfig) {
      const fallbackContent = `# ${defaultConfig.name} 平台特性\n\n使用默认配置。`;
      platformCache.set(key, fallbackContent);
      return fallbackContent;
    }
    throw new Error(`未知的平台: ${platform}`);
  }
}

/**
 * 构建可注入提示词的平台段落
 * 
 * @param {string} platform - 平台名称
 * @returns {Promise<string>} 可注入提示词的 Markdown 段落
 */
async function buildPlatformPromptSection(platform) {
  const config = getPlatformConfig(platform);
  
  return `
## 平台特性: ${config.name}

**核心参数**:
- 节奏: ${config.pace}
- Hook 窗口: ${config.hook_window}
- 视觉风格: ${config.visual_style}
- 最佳时长: ${config.optimal_length}

**内容建议**:
- ✅ ${config.dos.join('\n- ✅ ')}
- ❌ ${config.donts.join('\n- ❌ ')}

**Hook 推荐**: ${config.hook.preferred.join(', ')}

**CTA 策略**: ${config.cta.example} (${config.cta.position})
`;
}

/**
 * 获取平台的 Hook 推荐
 * 
 * @param {string} platform - 平台名称
 * @returns {string[]} 推荐的 Hook 类型列表
 */
function getRecommendedHooks(platform) {
  const config = getPlatformConfig(platform);
  return config.hook?.preferred || ['curiosity_gap', 'pattern_interrupt'];
}

/**
 * 获取平台的 CTA 推荐
 * 
 * @param {string} platform - 平台名称
 * @returns {Object} CTA 配置 { primary, example, position }
 */
function getRecommendedCTA(platform) {
  const config = getPlatformConfig(platform);
  return config.cta || { primary: 'soft', example: '试试看吧', position: 'end' };
}

/**
 * 清除平台缓存
 * 
 * @param {string} [platform] - 平台名称，不传则清除所有
 */
function clearPlatformCache(platform) {
  if (platform) {
    platformCache.delete(platform.toLowerCase());
  } else {
    platformCache.clear();
  }
}

module.exports = {
  getPlatformConfig,
  loadPlatformKnowledge,
  buildPlatformPromptSection,
  getRecommendedHooks,
  getRecommendedCTA,
  clearPlatformCache,
  DEFAULT_PLATFORM_CONFIGS,
};
