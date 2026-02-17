/**
 * SD2 服务 (Seedance 2.0 Service)
 *
 * 核心功能：
 * - parseReferenceVideo: 对标视频解析（VLM 视觉理解）
 * - generateStrategyBrief: 生成策略简报
 * - generateStoryboard: 生成分镜脚本
 * - generateUGCIdea: 无对标视频时生成 UGC 创意
 *
 * 依赖：
 * - geminiService: Gemini API 调用封装
 * - promptLoader: 提示词模板加载
 * - config: 配置项
 */

const fs = require('fs').promises;
const path = require('path');
const config = require('../config');
const { getFilledTemplate } = require('../promptLoader');
const {
  callGeminiVLMReferenceFormat,
  callGeminiWithMedia,
  parseJSONResponse,
  normalizeImages,
  imagesToParts,
} = require('./geminiService');

/**
 * 读取视频文件并转为 base64
 * @param {string} videoPath - 视频文件路径
 * @returns {Promise<string>} base64 编码的视频内容
 */
async function readVideoAsBase64(videoPath) {
  const buffer = await fs.readFile(videoPath);
  return buffer.toString('base64');
}

/**
 * 解析对标视频
 *
 * 读取压缩后的视频文件，使用 Gemini VLM 进行视觉理解，
 * 输出结构化的视频解析结果（shots 时间轴、镜头形态、情绪能量等）
 *
 * @param {Object} params
 * @param {string} params.projectId - 项目 ID
 * @param {string} params.videoPath - 视频文件路径（绝对路径或相对于项目目录）
 * @param {number} [params.videoFps] - 视觉采样 FPS，默认使用 config.VLM_VIDEO_FPS
 * @returns {Promise<{video_parse: Object, success: boolean}>}
 */
async function parseReferenceVideo({ projectId, videoPath, videoFps }) {
  try {
    const fps = videoFps || config.VLM_VIDEO_FPS || 10;

    // 解析视频路径（支持绝对路径或相对于项目目录）
    let resolvedVideoPath = videoPath;
    if (!path.isAbsolute(videoPath)) {
      const projectDir = path.join(config.PUBLIC_DIR, projectId);
      resolvedVideoPath = path.join(projectDir, videoPath);
    }

    // 检查文件是否存在
    try {
      await fs.access(resolvedVideoPath);
    } catch {
      throw new Error(`视频文件不存在: ${resolvedVideoPath}`);
    }

    console.log(`[sd2Service] 开始解析视频: ${resolvedVideoPath}, FPS: ${fps}`);

    // 读取视频并转为 base64
    const videoBase64 = await readVideoAsBase64(resolvedVideoPath);
    console.log(`[sd2Service] 视频已读取，base64 大小: ${(videoBase64.length / 1024 / 1024).toFixed(2)}MB`);

    // 加载提示词模板
    const template = await getFilledTemplate('sd2/1_VideoParse', {
      video_desc: '', // 视频描述可选，VLM 优先使用视频内容
      duration_sec: '', // 时长由 VLM 自行判断
      brand_tone: '',
      dialogue_hints: '',
    });

    // 构建完整提示词
    const prompt = `${template.system}\n\n${template.user}`;

    // 调用 Gemini VLM
    const model = config.GEMINI_MODEL || 'gemini-3-flash-preview';
    const timeout = config.GEMINI_VIDEO_PARSE_TIMEOUT || 300000;

    const responseText = await callGeminiVLMReferenceFormat({
      model,
      videoBase64,
      videoFps: fps,
      prompt,
      timeout,
    });

    // 解析 JSON 响应
    const parsed = parseJSONResponse(responseText, 'parseReferenceVideo');

    console.log(`[sd2Service] 视频解析完成，识别到 ${parsed.video_parse?.shots?.length || 0} 个 shots`);

    return {
      video_parse: parsed.video_parse || parsed,
      success: true,
    };
  } catch (err) {
    console.error('[sd2Service] 视频解析失败:', err.message);
    throw new Error(`视频解析失败: ${err.message}`);
  }
}

/**
 * 生成策略简报
 *
 * 基于商品信息、目标受众，并参考对标视频结构，生成可审计的策略简报
 *
 * @param {Object} params
 * @param {string} params.projectId - 项目 ID
 * @param {string} params.productImageBase64 - 商品图片 base64
 * @param {string|Object} params.product - 商品信息（名称、描述、场景等）
 * @param {string} params.audience - 目标受众
 * @param {Object} [params.videoParse] - 对标视频解析结果（可选）
 * @param {string} [params.platform] - 目标平台（可选）
 * @param {string} [params.region] - 目标地域（可选）
 * @returns {Promise<Object>} 策略简报对象
 */
async function generateStrategyBrief({
  projectId,
  productImageBase64,
  product,
  audience,
  videoParse,
  platform,
  region,
}) {
  try {
    // 推断默认语言
    const defaultLanguage = inferLanguage(region, platform);

    // 构建商品描述文本
    const productText = typeof product === 'object'
      ? JSON.stringify(product, null, 2)
      : String(product);

    // 构建对标视频结构参考文本
    const videoStructureRef = videoParse
      ? JSON.stringify(videoParse, null, 2)
      : '未提供对标视频';

    // 构建 video_parse 风格参考文本
    const videoParseText = videoParse
      ? `\n## 对标视频风格参考\n${JSON.stringify({
          content_structure: videoParse.content_structure,
          hook_technique: videoParse.hook_technique,
          cut_density: videoParse.cut_density,
          camera_angle: videoParse.dominant_visual_style?.primary_angle,
          lighting: videoParse.dominant_visual_style?.primary_lighting,
          color_tone: videoParse.dominant_visual_style?.primary_color_tone,
        }, null, 2)}`
      : '';

    // 加载提示词模板
    const template = await getFilledTemplate('sd2/2_StrategyBrief', {
      video_structure_reference: videoStructureRef,
      video_parse: videoParseText,
      product: productText,
      audience: audience || 'general audience',
      default_language: defaultLanguage,
    });

    console.log(`[sd2Service] 生成策略简报，商品: ${productText.substring(0, 50)}...`);

    // 构建多媒体 parts（包含商品图）
    const images = normalizeImages(productImageBase64);
    const mediaParts = imagesToParts(images);

    // 调用 Gemini
    const model = config.GEMINI_STRATEGY_MODEL || 'gemini-3-pro-preview';

    const responseText = await callGeminiWithMedia({
      model,
      systemPrompt: template.system,
      userPrompt: template.user,
      mediaParts,
      responseSchema: undefined, // 使用模板中定义的 schema
      timeout: 180000,
    });

    // 解析 JSON 响应
    const parsed = parseJSONResponse(responseText, 'generateStrategyBrief');

    console.log(`[sd2Service] 策略简报生成完成: ${parsed.strategy_brief?.product_profile?.name || 'unknown'}`);

    return parsed.strategy_brief || parsed;
  } catch (err) {
    console.error('[sd2Service] 策略简报生成失败:', err.message);
    throw new Error(`策略简报生成失败: ${err.message}`);
  }
}

/**
 * 生成分镜脚本
 *
 * 基于策略简报生成单镜头级分镜指令（纯文字路线，动态 shot 数量）
 *
 * @param {Object} params
 * @param {string} params.projectId - 项目 ID
 * @param {Object} params.strategyBrief - 策略简报
 * @param {number} params.durationSec - 视频时长（秒）
 * @param {string} [params.brandTone] - 品牌调性（可选）
 * @param {Object} [params.videoParse] - 对标视频解析结果（可选）
 * @param {string} [params.platform] - 目标平台（可选）
 * @returns {Promise<Object>} 分镜脚本对象
 */
async function generateStoryboard({
  projectId,
  strategyBrief,
  durationSec,
  brandTone,
  videoParse,
  platform,
}) {
  try {
    // 验证时长
    const validDurations = [10, 15, 20, 25, 30];
    if (!validDurations.includes(durationSec)) {
      throw new Error(`不支持的时长: ${durationSec}秒，仅支持 10/15/20/25/30 秒`);
    }

    // 构建策略简报文本
    const strategyText = typeof strategyBrief === 'object'
      ? JSON.stringify(strategyBrief, null, 2)
      : String(strategyBrief);

    // 构建 video_parse 文本
    const videoParseText = videoParse
      ? JSON.stringify(videoParse, null, 2)
      : '未提供对标视频解析';

    // 加载提示词模板
    const template = await getFilledTemplate('sd2/3b_Storyboard_Text', {
      strategy_brief: strategyText,
      video_parse: videoParseText,
      duration_sec: durationSec,
      brand_tone: brandTone || strategyBrief?.creative_bounds?.brand_tone || 'vlog',
      tone_detail: '',
      platform: platform || 'general',
    });

    console.log(`[sd2Service] 生成分镜脚本，时长: ${durationSec}秒`);

    // 调用 Gemini（纯文本任务）
    const model = config.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';

    const responseText = await callGeminiWithMedia({
      model,
      systemPrompt: template.system,
      userPrompt: template.user,
      mediaParts: [], // 纯文本任务，无多媒体
      responseSchema: undefined,
      timeout: 180000,
    });

    // 解析 JSON 响应
    const parsed = parseJSONResponse(responseText, 'generateStoryboard');

    console.log(`[sd2Service] 分镜脚本生成完成: ${parsed.total_shot_count || 0} shots`);

    return parsed;
  } catch (err) {
    console.error('[sd2Service] 分镜脚本生成失败:', err.message);
    throw new Error(`分镜脚本生成失败: ${err.message}`);
  }
}

/**
 * 生成 UGC 创意脚本
 *
 * 当无对标视频时，基于商品信息和目标受众生成 UGC 风格的创意主题和口播脚本
 *
 * @param {Object} params
 * @param {string} params.projectId - 项目 ID
 * @param {string|Object} params.product - 商品信息
 * @param {string} params.audience - 目标受众
 * @param {string} [params.brandTone] - 品牌调性（可选，默认 vlog）
 * @returns {Promise<Object>} UGC 创意对象 {topic, script, visual_cues}
 */
async function generateUGCIdea({ projectId, product, audience, brandTone }) {
  try {
    // 构建商品描述文本
    const productText = typeof product === 'object'
      ? JSON.stringify(product, null, 2)
      : String(product);

    // 加载提示词模板
    const template = await getFilledTemplate('sd2/1b_UGCCreator', {
      product: productText,
      audience: audience || '年轻消费者',
      brand_tone: brandTone || 'vlog',
    });

    console.log(`[sd2Service] 生成 UGC 创意，商品: ${productText.substring(0, 50)}...`);

    // 调用 Gemini（纯文本任务）
    const model = config.GEMINI_TEXT_MODEL || 'gemini-3-flash-preview';

    const responseText = await callGeminiWithMedia({
      model,
      systemPrompt: template.system,
      userPrompt: template.user,
      mediaParts: [], // 纯文本任务
      responseSchema: undefined,
      timeout: 60000,
    });

    // 解析 JSON 响应
    const parsed = parseJSONResponse(responseText, 'generateUGCIdea');

    console.log(`[sd2Service] UGC 创意生成完成: ${parsed.topic || 'unknown'}`);

    return parsed;
  } catch (err) {
    console.error('[sd2Service] UGC 创意生成失败:', err.message);
    throw new Error(`UGC 创意生成失败: ${err.message}`);
  }
}

/**
 * 根据地域和平台推断默认语言
 * @param {string} region - 地域
 * @param {string} platform - 平台
 * @returns {string} 语言代码
 */
function inferLanguage(region, platform) {
  const regionLower = (region || '').toLowerCase();
  const platformLower = (platform || '').toLowerCase();

  // 地域优先
  if (regionLower.includes('中国') || regionLower.includes('china') || regionLower.includes('zh')) {
    return 'zh-CN';
  }
  if (regionLower.includes('美国') || regionLower.includes('usa') || regionLower.includes('america')) {
    return 'en-US';
  }
  if (regionLower.includes('英国') || regionLower.includes('uk') || regionLower.includes('britain')) {
    return 'en-GB';
  }
  if (regionLower.includes('德国') || regionLower.includes('germany') || regionLower.includes('deutsch')) {
    return 'de-DE';
  }
  if (regionLower.includes('法国') || regionLower.includes('france') || regionLower.includes('français')) {
    return 'fr-FR';
  }
  if (regionLower.includes('印尼') || regionLower.includes('indonesia') || regionLower.includes('id')) {
    return 'id-ID';
  }
  if (regionLower.includes('泰国') || regionLower.includes('thailand') || regionLower.includes('th')) {
    return 'th-TH';
  }
  if (regionLower.includes('越南') || regionLower.includes('vietnam') || regionLower.includes('vi')) {
    return 'vi-VN';
  }
  if (regionLower.includes('日本') || regionLower.includes('japan') || regionLower.includes('jp')) {
    return 'ja-JP';
  }
  if (regionLower.includes('韩国') || regionLower.includes('korea') || regionLower.includes('kr')) {
    return 'ko-KR';
  }
  if (regionLower.includes('沙特') || regionLower.includes('saudi') || regionLower.includes('阿联酋') || regionLower.includes('uae')) {
    return 'ar-SA';
  }

  // 平台推断
  if (platformLower.includes('douyin') || platformLower.includes('tiktok_cn')) {
    return 'zh-CN';
  }

  // 默认美式英语
  return 'en-US';
}

module.exports = {
  parseReferenceVideo,
  generateStrategyBrief,
  generateStoryboard,
  generateUGCIdea,
};
