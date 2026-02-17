/**
 * 变体参数构建器 (variantParamBuilder.js)
 *
 * 为裂变 Pipeline 构建各步骤所需的参数对象。
 * 从 variant 记录和 sharedData 中提取和转换数据。
 */

/**
 * 构建策略简报生成参数
 *
 * @param {Object} variant - 变体记录（包含 target_audience, scene, tone 等）
 * @param {Object} sharedData - 共享数据（productAnalysis, productImageBase64, videoParse 等）
 * @returns {Object} generateStrategyBrief 所需的参数对象
 */
function buildStrategyParams(variant, sharedData) {
  // 构建商品描述
  const productParts = [];

  if (sharedData.productAnalysis) {
    const pa = sharedData.productAnalysis;
    if (pa.product_name) productParts.push(`商品名称: ${pa.product_name}`);
    if (pa.category) productParts.push(`品类: ${pa.category}`);
    if (pa.core_features?.length) productParts.push(`核心特点: ${pa.core_features.join(', ')}`);
    if (pa.unique_selling_points?.length) productParts.push(`卖点: ${pa.unique_selling_points.join(', ')}`);
    if (pa.usage_scenarios?.length) productParts.push(`使用场景: ${pa.usage_scenarios.join(', ')}`);
  }

  if (sharedData.productInfo) {
    productParts.push(`用户补充: ${sharedData.productInfo}`);
  }

  // 添加场景和调性信息
  if (variant.scene) {
    productParts.push(`场景: ${variant.scene}`);
  }
  if (variant.tone) {
    productParts.push(`调性: ${variant.tone}`);
  }
  if (variant.platform) {
    productParts.push(`平台: ${variant.platform}`);
  }
  if (variant.region) {
    productParts.push(`地域: ${variant.region}`);
  }

  const product = productParts.join('\n');

  return {
    productImageBase64: sharedData.productImageBase64,
    product,
    audience: variant.target_audience || 'general audience',
    videoParse: sharedData.videoParse || sharedData.templateVideoParse,
    platform: variant.platform,
    region: variant.region,
  };
}

/**
 * 构建分镜生成参数
 *
 * @param {Object} variant - 变体记录
 * @param {Object} strategyBrief - 策略简报结果
 * @param {Object} sharedData - 共享数据
 * @returns {Object} generateStoryboard 所需的参数对象
 */
function buildStoryboardParams(variant, strategyBrief, sharedData) {
  // 从 fission_config 或 variant 中获取时长
  let durationSec = 15; // 默认 15 秒

  // 尝试从变体中获取时长
  if (variant.duration_sec) {
    durationSec = variant.duration_sec;
  } else if (variant.durationSec) {
    durationSec = variant.durationSec;
  }

  // 确保时长在有效范围内
  const validDurations = [10, 15, 20, 25, 30];
  if (!validDurations.includes(durationSec)) {
    // 根据时长取最近的合法值
    if (durationSec < 12) durationSec = 10;
    else if (durationSec < 17) durationSec = 15;
    else if (durationSec < 22) durationSec = 20;
    else if (durationSec < 27) durationSec = 25;
    else durationSec = 30;
  }

  return {
    strategyBrief,
    durationSec,
    brandTone: variant.tone || strategyBrief?.creative_bounds?.brand_tone || 'vlog',
    videoParse: sharedData.videoParse || sharedData.templateVideoParse,
    platform: variant.platform,
  };
}

/**
 * 构建视频提示词生成参数
 *
 * @param {Object} variant - 变体记录
 * @param {Object} storyboard - 分镜结果
 * @param {Object} sharedData - 共享数据
 * @returns {Object} 视频生成所需的参数
 */
function buildVideoPromptParams(variant, storyboard, sharedData) {
  // 从分镜中提取 visual_cues
  const visualCues = [];
  if (storyboard.blocks) {
    for (const block of storyboard.blocks) {
      if (block.video_view) {
        visualCues.push(block.video_view);
      }
    }
  }

  return {
    audience: variant.target_audience,
    scene: variant.scene,
    tone: variant.tone,
    platform: variant.platform,
    visualCues,
    productInfo: sharedData.productInfo,
  };
}

module.exports = {
  buildStrategyParams,
  buildStoryboardParams,
  buildVideoPromptParams,
};
