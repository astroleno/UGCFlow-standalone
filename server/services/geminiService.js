/**
 * Gemini API 服务封装（geminiService.js）
 * 
 * 用于 UGC 工作流的 AI 调用：
 * - analyzeProduct()               : VLM 商品分析（多模态）
 * - callGeminiLLM()                : 通用 LLM 调用（文本/多模态 → JSON）
 * - callGeminiWithMedia()          : 多模态调用（支持视频）
 * - callGeminiVLMReferenceFormat() : VLM 视频解析（参考脚本格式）
 * - parseJSONResponse()            : 解析 LLM 返回的 JSON
 *
 
 * 架构设计：
 * - 使用 Gemini API 的 systemInstruction 字段分离系统/用户提示词
 * - 通用 callGeminiLLM() 封装减少重复代码
 * - 提示词模板由 promptLoader.js 加载和解析
 * - 使用 responseSchema 强制约束 JSON 输出格式，减少格式错误
 */

const { Agent, fetch: undiciFetch } = require('undici');
const config = require('../config');
const { getFilledTemplate, fillTemplate } = require('../promptLoader');

// ============================================================
// JSON Schema 定义（用于 responseSchema 强制约束）
// ============================================================

/**
 * Step 2: 商品分析 JSON Schema
 */
const PRODUCT_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    product_name: { type: 'string' },
    category: { type: 'string' },
    appearance: { type: 'string' },
    core_features: {
      type: 'array',
      items: { type: 'string' },
    },
    unique_selling_points: {
      type: 'array',
      items: { type: 'string' },
    },
    target_audience: {
      type: 'object',
      properties: {
        age_range: { type: 'string' },
        gender: { type: 'string' },
        lifestyle: { type: 'string' },
      },
      required: ['age_range', 'gender', 'lifestyle'],
    },
    usage_scenarios: {
      type: 'array',
      items: { type: 'string' },
    },
    marketing_copy: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        description: { type: 'string' },
        slogan: { type: 'string' },
      },
      required: ['headline', 'description', 'slogan'],
    },
    fission_suggestions: {
      type: 'object',
      properties: {
        audiences: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              value: { type: 'string' },
              confidence: { type: 'number' },
              reason: { type: 'string' },
            },
            required: ['value', 'confidence', 'reason'],
          },
        },
        scenes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              value: { type: 'string' },
              confidence: { type: 'number' },
              reason: { type: 'string' },
            },
            required: ['value', 'confidence', 'reason'],
          },
        },
        tones: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              value: { type: 'string' },
              confidence: { type: 'number' },
              reason: { type: 'string' },
            },
            required: ['value', 'confidence', 'reason'],
          },
        },
      },
      required: ['audiences', 'scenes', 'tones'],
    },
  },
  required: [
    'product_name',
    'category',
    'appearance',
    'core_features',
    'unique_selling_points',
    'target_audience',
    'usage_scenarios',
    'marketing_copy',
    'fission_suggestions',
  ],
};


// ============================================================
// 基础设施：HTTP 客户端 + 工具函数
// ============================================================

/**
 * 自定义 HTTP Agent：延长超时时间
 * Gemini API 响应可能较慢（尤其是图片生成），需要更长的超时
 */
const longTimeoutAgent = new Agent({
  headersTimeout: 300000,  // 5 分钟（默认 30s 太短）
  bodyTimeout: 300000,     // 5 分钟
  keepAliveTimeout: 60000, // 1 分钟保活
});

/**
 * 确保必要的 API Key 已配置
 * @param {string} value - API Key 值
 * @param {string} label - 配置项名称（用于错误提示）
 * @throws {Error} 当 API Key 未配置时
 */
function ensureKey(value, label) {
  if (!value) {
    throw new Error(`${label} 未配置，请在环境变量中设置`);
  }
}

/**
 * 标准化图片输入为统一数组格式
 * 
 * 支持多种输入形式：
 * - 纯 base64 字符串
 * - data URL 字符串（data:image/png;base64,...）
 * - 对象 { base64, mimeType }
 * - 以上类型的数组
 * 
 * @param {string|Object|Array} images - 图片数据（多种格式兼容）
 * @param {string} defaultMimeType - 无法推断时使用的默认 MIME 类型
 * @returns {Array<{base64: string, mimeType: string, label: string}>}
 */
function normalizeImages(images, defaultMimeType = 'image/png') {
  // 数组输入：逐个标准化
  if (Array.isArray(images)) {
    return images.map((img, i) => {
      if (typeof img === 'string') {
        let mimeType = defaultMimeType;
        if (img.startsWith('data:')) {
          const match = img.match(/^data:([^;]+);base64,/);
          if (match) mimeType = match[1];
        }
        return { base64: img, mimeType, label: `图${i + 1}` };
      }
      return {
        base64: img.base64 || img.data,
        mimeType: img.mimeType || img.mime_type || defaultMimeType,
        label: img.label || `图${i + 1}`,
      };
    });
  }

  // 对象输入：包装为数组
  if (typeof images === 'object' && images !== null) {
    return [{
      base64: images.base64 || images.data,
      mimeType: images.mimeType || images.mime_type || defaultMimeType,
      label: images.label || '参考图',
    }];
  }

  // 字符串输入：单张图片
  if (typeof images === 'string') {
    let mimeType = defaultMimeType;
    if (images.startsWith('data:')) {
      const match = images.match(/^data:([^;]+);base64,/);
      if (match) mimeType = match[1];
    }
    return [{ base64: images, mimeType, label: '参考图' }];
  }

  return [];
}

/**
 * 将标准化的图片列表转换为 Gemini API 的 inline_data parts 格式
 * @param {Array} imageList - normalizeImages() 返回的图片数组
 * @returns {Array} Gemini API 的 parts 数组
 */
function imagesToParts(imageList) {
  return imageList.map(img => {
    // 去除 data URL 前缀，只保留纯 base64 数据
    const base64Data = img.base64.replace(/^data:image\/[^;]+;base64,/, '');
    return { inline_data: { mime_type: img.mimeType, data: base64Data } };
  });
}

/**
 * 发送 JSON 请求（带超时控制）
 * 
 * @param {string} url - 请求地址
 * @param {Object} options - fetch 选项 + 额外配置
 * @param {number} [options.timeout=180000] - 超时时间（毫秒）
 * @param {boolean} [options.longTimeout=true] - 是否使用延长超时的 Agent
 * @returns {Promise<Object>} JSON 响应体
 */
async function requestJSON(url, options = {}) {
  const { timeout = 180000, longTimeout = true, ...fetchOptions } = options;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await undiciFetch(url, {
      ...fetchOptions,
      signal: controller.signal,
      dispatcher: longTimeout ? longTimeoutAgent : undefined,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`请求失败 ${response.status}: ${text}`);
    }
    return response.json();
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error(`请求超时（${timeout / 1000}秒）`);
    }
    throw err;
  }
}

// ============================================================
// VLM 视频解析（完全对齐 reference/mvp/02b_understand_vlm_with_preprocess.js）
// ============================================================

/**
 * VLM 视频解析 - 与参考脚本保持一致
 * 参考：reference/mvp/02b_understand_vlm_with_preprocess.js
 * 差异点已排除：使用原生 fetch、?key= 认证、无 dispatcher、无 AbortController
 *
 * @param {Object} params
 * @param {string} params.model - 模型名
 * @param {string} params.videoBase64 - 视频 base64
 * @param {number} params.videoFps - 视觉采样 FPS
 * @param {string} params.prompt - 完整提示词
 * @param {number} [params.timeout=180000] - 超时 ms（上传 8MB + 解析 20s，180s 覆盖慢网络）
 * @returns {Promise<string>} 模型返回的原始文本
 */
async function callGeminiVLMReferenceFormat({ model, videoBase64, videoFps, prompt, timeout = 180000 }) {
  // 与参考脚本一致：YUNWU_API_KEY_UV || YUNWU_API_KEY，fallback YUNWU_KEY
  const apiKey = config.YUNWU_API_KEY || config.YUNWU_KEY;
  if (!apiKey) {
    throw new Error('请设置 YUNWU_API_KEY_UV / YUNWU_API_KEY / YUNWU_KEY 环境变量');
  }

  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          {
            inline_data: { mime_type: 'video/mp4', data: videoBase64 },
            video_metadata: { fps: videoFps },
          },
          { text: prompt },
        ],
      },
    ],
  };

  const url = `${config.YUNWU_BASE}/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const bodyStr = JSON.stringify(body);
  console.log(`[gemini] VLM 参考格式: model=${model}, fps=${videoFps}, bodySize=${(bodyStr.length / 1024 / 1024).toFixed(2)}MB, timeout=${timeout}ms (含上传+解析)`);

  const controller = new AbortController();
  const timeoutId = timeout > 0 ? setTimeout(() => controller.abort(), timeout) : null;

  try {
    const fetchOptions = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: bodyStr,
    };
    if (timeout > 0) fetchOptions.signal = controller.signal;

    console.log('[gemini] fetch 开始...');
    const response = await fetch(url, fetchOptions);
    console.log('[gemini] fetch 返回: status=', response.status);
    if (timeoutId) clearTimeout(timeoutId);

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`VLM API 调用失败: HTTP ${response.status} - ${text.substring(0, 200)}`);
    }

    const result = await response.json();
    console.log('[gemini] response.json 解析完成, candidates=', result.candidates?.length);
    if (!result.candidates || !Array.isArray(result.candidates) || result.candidates.length === 0) {
      throw new Error(`VLM API 返回格式异常: ${JSON.stringify(result).substring(0, 200)}`);
    }

    let textContent = '';
    for (const candidate of result.candidates) {
      if (candidate.content && candidate.content.parts) {
        for (const part of candidate.content.parts) {
          if (part.text) textContent += part.text + '\n';
        }
      }
    }
    if (!textContent.trim()) {
      throw new Error('VLM API 未返回有效内容');
    }
    return textContent.trim();
  } catch (err) {
    if (timeoutId) clearTimeout(timeoutId);
    console.error('[gemini] VLM 调用异常:', err.name, err.message);
    if (err.name === 'AbortError') {
      throw new Error(`请求超时（${timeout / 1000}秒）`);
    }
    throw err;
  }
}

// ============================================================
// 通用 Gemini LLM 调用封装
// ============================================================

/**
 * 通用 Gemini LLM 调用（文本/多模态输入 → 文本/JSON 输出）
 * 
 * 使用 systemInstruction 字段分离系统提示词和用户提示词，
 * 相比将两者拼接在一起，模型对指令的遵循度更高。
 * 
 * @param {Object} params - 调用参数
 * @param {string} params.model - Gemini 模型名称（如 'gemini-3-flash-preview'）
 * @param {string} params.systemPrompt - 系统提示词（定义角色和行为）
 * @param {string} params.userPrompt - 用户提示词（已注入变量的具体任务）
 * @param {Array}  [params.images=[]] - 图片 parts 数组（来自 imagesToParts）
 * @param {boolean} [params.responseJson=true] - 是否强制 JSON 格式输出
 * @param {Object} [params.responseSchema] - JSON Schema 定义（用于强制约束输出结构）
 * @param {number} [params.maxTokens=8192] - 最大输出 token 数
 * @param {number} [params.thinkingBudget] - 思考预算（可选，0=禁用思考）
 * @returns {Promise<string>} 模型返回的原始文本
 */
async function callGeminiLLM({
  model,
  systemPrompt,
  userPrompt,
  images = [],
  responseJson = true,
  responseSchema,
  maxTokens = 8192,
  thinkingBudget,
}) {
  ensureKey(config.YUNWU_KEY, 'YUNWU_KEY');

  // 构建用户消息 parts（图片在前，文本在后 — Gemini 推荐顺序）
  const userParts = [...images, { text: userPrompt }];

  // 构建请求体，使用 systemInstruction 分离系统提示词
  const payload = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: userParts }],
    generationConfig: {
      maxOutputTokens: maxTokens,
      ...(responseJson && { responseMimeType: 'application/json' }),
      // 如果提供了 responseSchema，添加到 generationConfig（Gemini 官方格式：responseJsonSchema 直接传 schema 对象）
      ...(responseSchema && { responseJsonSchema: responseSchema }),
    },
  };

  // 可选：控制思考模式（thinkingBudget: 0 = 禁用 CoT 思考）
  if (thinkingBudget !== undefined) {
    payload.thinkingConfig = { thinkingBudget };
  }

  const result = await requestJSON(
    `${config.YUNWU_BASE}/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${config.YUNWU_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );

  // 思考模式会返回多 parts（thought + 实际输出），需排除 thought 部分取实际 JSON
  return extractResponseText(result);
}

/**
 * 通用 Gemini 多模态调用（支持图片 + 视频）
 *
 * 用于 Seedance 对标视频解析等需要视频输入的场景。
 *
 * @param {Object} params - 调用参数
 * @param {string} params.model - 模型名称
 * @param {string} params.systemPrompt - 系统提示词
 * @param {string} params.userPrompt - 用户提示词
 * @param {Array}  [params.mediaParts=[]] - 多媒体 parts 数组，每项为 { inline_data: { mime_type, data } }
 * @param {Object} [params.responseSchema] - JSON Schema
 * @param {number} [params.timeout] - 超时（毫秒），视频解析建议 600000（10 分钟）
 * @returns {Promise<string>} 模型返回的原始文本
 */
async function callGeminiWithMedia({
  model,
  systemPrompt,
  userPrompt,
  mediaParts = [],
  responseSchema,
  maxTokens = 8192,
  timeout,
  /** 可选：覆盖 generationConfig，如 { temperature: 0.95 } 提升创意多样性 */
  generationConfigOverrides,
}) {
  ensureKey(config.YUNWU_KEY, 'YUNWU_KEY');

  const userParts = [...mediaParts, { text: userPrompt }];

  const payload = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: userParts }],
    generationConfig: {
      maxOutputTokens: maxTokens,
      responseMimeType: 'application/json',
      ...(responseSchema && { responseJsonSchema: responseSchema }),
      // Gemini 3 默认开启思考模式，会输出思考文本导致 JSON 解析失败；设为 low 减少思考输出
      ...(model && model.includes('gemini-3') && { thinkingConfig: { thinkingLevel: 'low' } }),
      ...(generationConfigOverrides || {}),
    },
  };

  const requestOptions = {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.YUNWU_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  };
  if (timeout != null) {
    requestOptions.timeout = timeout;
    console.log(`[gemini] callGeminiWithMedia: timeout=${timeout}ms (${timeout / 1000}s)`);
  }

  const result = await requestJSON(
    `${config.YUNWU_BASE}/v1beta/models/${model}:generateContent`,
    requestOptions
  );

  // 若模型返回多 parts（思考 part + 实际输出 part），只取非思考部分，避免 JSON 解析到思考文本
  return extractResponseText(result);
}

/**
 * 从 Gemini API 响应中提取实际输出文本（跳过 thought 部分）
 * Gemini 3 思考模式可能返回多个 parts，其中 thought=true 为思考内容，需排除
 * @param {Object} result - API 返回的 result
 * @returns {string} 拼接后的实际输出文本
 */
function extractResponseText(result) {
  const parts = result?.candidates?.[0]?.content?.parts;
  if (!parts || !Array.isArray(parts)) return '';

  const nonThoughtTexts = parts
    .filter((p) => p && p.text && !p.thought)
    .map((p) => p.text);

  const text = nonThoughtTexts.join('').trim();
  // 若无非思考部分（如未启用 includeThoughts 时所有内容在同一 part），回退到首个 part
  return text || (parts[0]?.text || '').trim();
}

/**
 * 解析 LLM 返回的 JSON 文本
 * 
 * 支持多种格式：
 * - 纯 JSON 字符串
 * - markdown code block 包裹的 JSON
 * - 包含前缀/后缀文字的 JSON
 * 
 * @param {string} text - LLM 返回的原始文本
 * @param {string} context - 上下文标识（用于错误日志）
 * @returns {Object|Array} 解析后的 JSON 对象或数组
 * @throws {Error} 当无法解析 JSON 时
 */
function parseJSONResponse(text, context = 'unknown') {
  const raw = text.trim();

  try {
    // 优先尝试直接解析（responseMimeType: 'application/json' 时通常有效）
    return JSON.parse(raw);
  } catch (e) {
    // 回退 1：尝试从 markdown code block 中提取
    const codeBlockMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (codeBlockMatch) {
      try {
        return JSON.parse(codeBlockMatch[1].trim());
      } catch (_) { }
    }

    // 回退 2：尝试提取最外层的 JSON 对象或数组（贪婪匹配首 { 到末 }）
    const jsonMatch = raw.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[1]);
      } catch (_) { }
    }

    // 回退 3：Gemini 3 思考模式可能前置思考文本，JSON 往往在末尾；从最后一个 { 开始尝试解析
    const lastBrace = raw.lastIndexOf('{');
    if (lastBrace >= 0) {
      try {
        return JSON.parse(raw.slice(lastBrace));
      } catch (_) { }
    }

    // 回退 4：从第一个 { 开始尝试解析（模型可能输出散文后跟 JSON）
    const firstBrace = raw.indexOf('{');
    if (firstBrace >= 0) {
      try {
        return JSON.parse(raw.slice(firstBrace));
      } catch (_) { }
    }

    // 全部失败：记录错误并抛出
    console.error(`[${context}] JSON 解析失败:`, e.message);
    console.error(`[${context}] 原始返回:`, raw.substring(0, 500));
    throw new Error(`${context} 结果解析失败`);
  }
}

// ============================================================
// 业务函数
// ============================================================

/**
 * VLM 商品分析（Step 2）
 *
 * 根据产品图片解析，可选传入用户填写的产品介绍、目标客群以辅助分析。
 * 输出包含：product_name, category, appearance, core_features,
 *          unique_selling_points, target_audience, usage_scenarios, marketing_copy
 *
 * @param {string} imageBase64 - 产品图片 base64（必填）
 * @param {string} [productInfo] - 用户填写的商品名称、描述/卖点（可选，目标客群与商品解耦）
 * @returns {Promise<Object>} 商品分析结果 JSON
 */
async function analyzeProduct(imageBase64, productInfo = '') {
  const template = await getFilledTemplate('sd2/1_ProductAnalysis', {});

  let userPrompt = template.user;
  const hasInfo = productInfo && String(productInfo).trim();
  if (hasInfo) {
    userPrompt += `\n\n【用户补充的产品信息】\n${String(productInfo).trim()}\n\n**重要**：请结合图片内容与上述用户补充信息进行综合分析。用户信息与图片一致时可优先采纳；若有冲突，以图片为准。`;
    console.log(`[analyzeProduct] 产品介绍: ${String(productInfo).length}字`);
  } else {
    console.log('[analyzeProduct] 仅图片解析，不传入产品介绍');
  }
  userPrompt += `\n\n请严格按照以下 JSON 格式输出（只输出 JSON，禁止 markdown 或散文）：\n${template.schema}`;

  const text = await callGeminiLLM({
    model: 'gemini-3-flash-preview',
    systemPrompt: template.system,
    userPrompt,
    images: imagesToParts(normalizeImages(imageBase64)),
    responseSchema: PRODUCT_ANALYSIS_SCHEMA,
  });

  return parseJSONResponse(text, 'analyzeProduct');
}

// ============================================================
// 模块导出
// ============================================================


module.exports = {
  // 商品分析
  analyzeProduct,
  // 工具函数（供其他模块使用）
  fillTemplate,
  normalizeImages,
  imagesToParts,
  // 多模态调用（支持视频）
  callGeminiWithMedia,
  callGeminiVLMReferenceFormat,
  parseJSONResponse,
};
