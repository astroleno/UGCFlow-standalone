/**
 * Performance Insights Service
 *
 * 提供基于历史数据和行业基准的性能洞察，用于优化 UGC 内容策略。
 *
 * 功能：
 * - 查询 performance_metrics 表获取高表现数据
 * - 如果无数据，自动降级到行业基准数据
 * - 生成自然语言 Insight，可直接注入提示词
 */

const db = require('../db');

/**
 * 行业基准数据
 * 当数据库无数据时使用，按品类和平台分类
 */
const INDUSTRY_BENCHMARKS = {
  beauty: {
    tiktok: {
      top_hooks: ['curiosity_gap', 'pattern_interrupt', 'movement', 'visual_transformation'],
      top_ctas: ['soft', 'engagement', 'question'],
      avoid_patterns: ['hard_sell_opening', 'long_intro', 'overuse_filters', 'fake_before_after'],
      avg_ctr: 4.2,
      avg_cvr: 2.8,
      engagement_rate: 8.5
    },
    instagram: {
      top_hooks: ['aesthetic_reveal', 'lifestyle_aspiration', 'product_showcase', 'tutorial_teaser'],
      top_ctas: ['soft', 'link_in_bio', 'save_this'],
      avoid_patterns: ['aggressive_selling', 'low_quality_video', 'too_many_hashtags', 'unrealistic_results'],
      avg_ctr: 3.1,
      avg_cvr: 1.9,
      engagement_rate: 6.2
    },
    'youtube-shorts': {
      top_hooks: ['problem_solution', 'story_hook', 'behind_scenes', 'expert_tips'],
      top_ctas: ['subscribe', 'learn_more', 'watch_full'],
      avoid_patterns: ['vertical_video_syndrome', 'no_captioning', 'abrupt_ending', 'repetitive_content'],
      avg_ctr: 5.8,
      avg_cvr: 1.5,
      engagement_rate: 7.3
    }
  },
  electronics: {
    tiktok: {
      top_hooks: ['unboxing_moment', 'feature_demo', 'comparison_reveal', 'durability_test'],
      top_ctas: ['engagement', 'comment_link', 'shop_now'],
      avoid_patterns: ['over_technical_jargon', 'spec_dump', 'fake_drops', 'misleading_speed_claims'],
      avg_ctr: 3.8,
      avg_cvr: 2.1,
      engagement_rate: 6.9
    },
    instagram: {
      top_hooks: ['product_in_use', 'lifestyle_integration', 'unboxing', 'aesthetic_flatlay'],
      top_ctas: ['link_in_bio', 'save_for_later', 'tag_friend'],
      avoid_patterns: ['cluttered_frame', 'harsh_lighting', 'over_editing', 'stock_photos'],
      avg_ctr: 2.5,
      avg_cvr: 1.4,
      engagement_rate: 4.8
    },
    'youtube-shorts': {
      top_hooks: ['quick_review', 'comparison', 'how_it_works', 'unboxing'],
      top_ctas: ['full_review', 'subscribe', 'watch_more'],
      avoid_patterns: ['unboxing_only', 'no_actual_use', 'biased_comparison', 'clickbait_specs'],
      avg_ctr: 4.2,
      avg_cvr: 1.2,
      engagement_rate: 5.5
    }
  },
  fashion: {
    tiktok: {
      top_hooks: ['outfit_transition', 'get_ready_with_me', 'haul_reveal', 'styling_tips'],
      top_ctas: ['engagement', 'link_in_bio', 'comment_outfit'],
      avoid_patterns: ['poor_lighting', 'messy_background', 'too_fast_cuts', 'unrealistic_body_image'],
      avg_ctr: 5.1,
      avg_cvr: 1.8,
      engagement_rate: 9.2
    },
    instagram: {
      top_hooks: ['outfit_inspo', 'closet_tour', 'styling_transformation', 'ootd'],
      top_ctas: ['shop_link', 'save_outfit', 'tag_brand'],
      avoid_patterns: ['over_filtering', 'unattainable_lifestyle', 'fast_fashion_glamorization', 'fake_try_on'],
      avg_ctr: 3.6,
      avg_cvr: 1.5,
      engagement_rate: 7.1
    },
    'youtube-shorts': {
      top_hooks: ['styling_hack', 'thrift_flip', 'capsule_wardrobe', 'trend_try_on'],
      top_ctas: ['full_video', 'subscribe', 'comment_style'],
      avoid_patterns: ['low_resolution', 'bad_audio', 'no_close_ups', 'misleading_sizing'],
      avg_ctr: 3.9,
      avg_cvr: 1.1,
      engagement_rate: 6.4
    }
  }
};

/**
 * 检查 performance_metrics 表是否存在
 * @returns {boolean}
 */
function checkTableExists() {
  try {
    const result = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='performance_metrics'"
    ).get();
    return !!result;
  } catch (err) {
    console.warn('[performanceInsights] 检查表存在性失败:', err.message);
    return false;
  }
}

/**
 * 从数据库查询性能数据
 * @param {Object} params - 查询参数
 * @param {string} params.category - 商品类目
 * @param {string} params.platform - 投放平台
 * @param {number} params.minCtr - 最小点击率阈值
 * @param {number} params.limit - 返回条数限制
 * @returns {{rows: Array, sampleSize: number}|null}
 */
function queryPerformanceData({ category, platform, minCtr, limit }) {
  try {
    // 检查表是否存在
    if (!checkTableExists()) {
      return null;
    }

    // 查询高表现数据
    const query = `
      SELECT 
        hook_type,
        cta_type,
        structure,
        AVG(ctr) as avg_ctr,
        AVG(cvr) as avg_cvr,
        COUNT(*) as sample_count
      FROM performance_metrics 
      WHERE category = ? 
        AND platform = ? 
        AND ctr >= ?
      GROUP BY hook_type, cta_type, structure
      ORDER BY avg_ctr DESC
      LIMIT ?
    `;

    const stmt = db.prepare(query);
    const rows = stmt.all(category, platform, minCtr, limit);

    if (rows.length === 0) {
      return null;
    }

    // 计算总样本量
    const sampleSize = rows.reduce((sum, row) => sum + row.sample_count, 0);

    return { rows, sampleSize };
  } catch (err) {
    console.warn('[performanceInsights] 数据库查询失败:', err.message);
    return null;
  }
}

/**
 * 从查询结果中提取 Top Hooks
 * @param {Array} rows - 数据库查询结果
 * @returns {string[]}
 */
function extractTopHooks(rows) {
  const hookCounts = {};
  
  rows.forEach(row => {
    if (row.hook_type) {
      hookCounts[row.hook_type] = (hookCounts[row.hook_type] || 0) + row.sample_count;
    }
  });

  return Object.entries(hookCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([hook]) => hook);
}

/**
 * 从查询结果中提取 Top CTAs
 * @param {Array} rows - 数据库查询结果
 * @returns {string[]}
 */
function extractTopCTAs(rows) {
  const ctaCounts = {};
  
  rows.forEach(row => {
    if (row.cta_type) {
      ctaCounts[row.cta_type] = (ctaCounts[row.cta_type] || 0) + row.sample_count;
    }
  });

  return Object.entries(ctaCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([cta]) => cta);
}

/**
 * 生成自然语言洞察文本
 * @param {Object} data - 洞察数据
 * @param {string} data.category - 商品类目
 * @param {string} data.platform - 投放平台
 * @param {string} data.confidence - 置信度
 * @param {number} data.sampleSize - 样本量
 * @param {string[]} data.topHooks - 高表现 hook 类型
 * @param {string[]} data.topCTAs - 高表现 CTA 类型
 * @param {string[]} data.avoidPatterns - 应避免的模式
 * @returns {string}
 */
function generateInsightText(data) {
  const { category, platform, confidence, sampleSize, topHooks, topCTAs, avoidPatterns } = data;
  
  const categoryNames = {
    beauty: '美妆',
    electronics: '数码电子',
    fashion: '时尚服饰'
  };
  
  const platformNames = {
    tiktok: 'TikTok',
    instagram: 'Instagram',
    'youtube-shorts': 'YouTube Shorts'
  };
  
  const categoryName = categoryNames[category] || category;
  const platformName = platformNames[platform] || platform;
  
  let text = `【${categoryName} 在 ${platformName} 上的表现洞察】\n\n`;
  
  // 数据置信度说明
  if (confidence === 'high') {
    text += `基于 ${sampleSize} 条历史数据的高置信度分析：\n`;
  } else if (confidence === 'medium') {
    text += `基于 ${sampleSize} 条历史数据的分析（样本量中等）：\n`;
  } else {
    text += `基于行业基准数据的参考建议（历史数据不足）：\n`;
  }
  
  // 高表现 Hook
  if (topHooks && topHooks.length > 0) {
    text += `\n高转化 Hook 类型：${topHooks.join('、')}。`;
    text += `这些开场方式在该品类和平台上表现突出，能够有效抓住用户注意力。`;
  }
  
  // 高表现 CTA
  if (topCTAs && topCTAs.length > 0) {
    text += `\n\n推荐 CTA 风格：${topCTAs.join('、')}。`;
    text += `这些行动号召方式更符合 ${platformName} 用户的行为习惯。`;
  }
  
  // 应避免的模式
  if (avoidPatterns && avoidPatterns.length > 0) {
    text += `\n\n需要避免的模式：${avoidPatterns.join('、')}。`;
    text += `这些内容特征在数据分析中表现较差，建议规避。`;
  }
  
  text += `\n\n建议：在创作内容时，优先考虑上述高表现模式，同时避免使用低效的内容策略。`;
  
  return text;
}

/**
 * 注入性能洞察
 * 
 * 主入口函数，根据输入参数返回结构化的性能洞察数据。
 * 优先使用数据库数据，无数据时降级到行业基准。
 *
 * @param {Object} context - 输入上下文
 * @param {string} context.category - 商品类目，如 'beauty', 'electronics', 'fashion'
 * @param {string} context.platform - 投放平台，如 'tiktok', 'instagram', 'youtube-shorts'
 * @param {number} [context.minCtr=2.0] - 最小点击率阈值
 * @param {number} [context.limit=10] - 返回条数限制
 * @returns {Promise<{
 *   text: string,
 *   confidence: 'high' | 'medium' | 'low',
 *   sample_size: number,
 *   last_updated: Date,
 *   top_hooks: string[],
 *   top_ctas: string[],
 *   avoid_patterns: string[]
 * }>}
 *
 * @example
 * const insights = await injectPerformanceInsights({
 *   category: 'beauty',
 *   platform: 'tiktok',
 *   minCtr: 3.0,
 *   limit: 5
 * });
 */
async function injectPerformanceInsights(context) {
  const {
    category,
    platform,
    minCtr = 2.0,
    limit = 10
  } = context;

  // 参数校验
  if (!category || typeof category !== 'string') {
    throw new Error('category 参数是必需的，必须是字符串');
  }
  if (!platform || typeof platform !== 'string') {
    throw new Error('platform 参数是必需的，必须是字符串');
  }

  try {
    // 1. 尝试从数据库查询
    const dbData = queryPerformanceData({ category, platform, minCtr, limit });
    
    let result;
    
    if (dbData && dbData.rows.length > 0) {
      // 使用数据库数据
      const topHooks = extractTopHooks(dbData.rows);
      const topCTAs = extractTopCTAs(dbData.rows);
      
      // 确定置信度
      let confidence = 'low';
      if (dbData.sampleSize >= 1000) {
        confidence = 'high';
      } else if (dbData.sampleSize >= 100) {
        confidence = 'medium';
      }
      
      // 获取基准数据作为补充（用于 avoid_patterns）
      const benchmarks = INDUSTRY_BENCHMARKS[category]?.[platform] || {};
      
      result = {
        text: '', // 将在下面生成
        confidence,
        sample_size: dbData.sampleSize,
        last_updated: new Date(),
        top_hooks: topHooks,
        top_ctas: topCTAs,
        avoid_patterns: benchmarks.avoid_patterns || []
      };
      
      // 生成自然语言文本
      result.text = generateInsightText({
        category,
        platform,
        confidence,
        sampleSize: dbData.sampleSize,
        topHooks,
        topCTAs,
        avoidPatterns: result.avoid_patterns
      });
      
    } else {
      // 2. 降级到行业基准数据
      console.log(`[performanceInsights] 无历史数据，使用行业基准: ${category}/${platform}`);
      
      const benchmarks = INDUSTRY_BENCHMARKS[category]?.[platform];
      
      if (!benchmarks) {
        // 没有该品类/平台的基准数据
        const fallbackText = `【${category} 在 ${platform} 上的表现洞察】\n\n暂无该品类在目标平台上的历史数据和行业基准。建议参考通用的 UGC 最佳实践进行内容创作。`;
        
        return {
          text: fallbackText,
          confidence: 'low',
          sample_size: 0,
          last_updated: new Date(),
          top_hooks: [],
          top_ctas: [],
          avoid_patterns: []
        };
      }
      
      result = {
        text: '', // 将在下面生成
        confidence: 'low',
        sample_size: 0,
        last_updated: new Date(),
        top_hooks: benchmarks.top_hooks || [],
        top_ctas: benchmarks.top_ctas || [],
        avoid_patterns: benchmarks.avoid_patterns || []
      };
      
      // 生成自然语言文本
      result.text = generateInsightText({
        category,
        platform,
        confidence: 'low',
        sampleSize: 0,
        topHooks: benchmarks.top_hooks,
        topCTAs: benchmarks.top_ctas,
        avoidPatterns: benchmarks.avoid_patterns
      });
    }
    
    return result;
    
  } catch (err) {
    console.error('[performanceInsights] 生成洞察失败:', err);
    
    // 最终降级：返回空结果但不抛出错误
    return {
      text: `【${category} 在 ${platform} 上的表现洞察】\n\n数据获取暂时不可用，请稍后重试或使用通用最佳实践。`,
      confidence: 'low',
      sample_size: 0,
      last_updated: new Date(),
      top_hooks: [],
      top_ctas: [],
      avoid_patterns: []
    };
  }
}

/**
 * 注册性能洞察占位符处理器
 * 
 * 用于知识库加载系统，支持 {{PERFORMANCE_INSIGHTS}} 占位符。
 * 自动从上下文提取 category 和 platform 参数。
 *
 * @param {Object} context - 上下文对象
 * @param {string} context.category - 商品类目
 * @param {string} context.platform - 投放平台
 * @returns {Promise<string>} 性能洞察文本
 */
async function performanceInsightsPlaceholder(context) {
  const insights = await injectPerformanceInsights(context);
  return insights.text;
}

module.exports = {
  injectPerformanceInsights,
  performanceInsightsPlaceholder,
  INDUSTRY_BENCHMARKS
};
