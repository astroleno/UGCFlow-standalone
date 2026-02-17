/**
 * 裂变路由
 *
 * API 端点：
 * - POST /api/fission/suggest - AI 联想扩展（种子 → N 个互斥建议）
 * - POST /api/fission/analyze-and-suggest - 商品分析 + 裂变预填建议（一步完成）
 * - POST /api/fission/start-with-upload - 上传商品图 + 笛卡尔积预览（不自动启动 Pipeline）
 * - POST /api/fission/evaluate - 变体预评估打分（返回 evaluations + selectedIds + tierConfig）
 * - PUT /api/fission/evaluation-selection - 保存用户勾选的变体 ID 列表
 * - PUT /api/fission/tier-config - 保存分级策略（A/B/C 阈值）
 * - POST /api/fission/start-selected - 启动选中变体的 Pipeline
 *
 * 用于 Step1 输入页：用户输入 1-2 个种子 → AI 扩展到 N 个 → 返回列表供勾选
 * 支持维度：audience（客群）、scene（场景）、tone（调性）、platform（平台）、region（地域）
 */

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const { randomUUID } = require('crypto');
const config = require('../config');
const projectDAO = require('../db/projectDAO');
const variantDAO = require('../db/variantDAO');
const pipelineOrchestrator = require('../services/pipelineOrchestrator');
const { callGeminiWithMedia, parseJSONResponse, analyzeProduct } = require('../services/geminiService');
const { getFilledTemplate } = require('../promptLoader');

const router = express.Router();

/** 解析 projects.evaluation_selection 为 selectedIds 数组，无效则返回 null */
function parseEvaluationSelection(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((id) => typeof id === 'string') : null;
  } catch {
    return null;
  }
}

/** 解析 projects.filter_state 为筛选状态，格式 { [dimension]: string[] } 被取消选中的标签 */
function parseFilterState(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return null;
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (Array.isArray(v) && v.every((x) => typeof x === 'string')) {
        out[k] = v;
      }
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/** 解析 projects.tier_config 为分级阈值，无效则返回默认值 { a_min: 8, b_min: 6 } */
function parseTierConfig(raw) {
  if (!raw || typeof raw !== 'string') return { a_min: 8, b_min: 6 };
  try {
    const obj = JSON.parse(raw);
    const a_min = typeof obj?.a_min === 'number' ? Math.round(obj.a_min * 10) / 10 : 8;
    const b_min = typeof obj?.b_min === 'number' ? Math.round(obj.b_min * 10) / 10 : 6;
    return { a_min, b_min };
  } catch {
    return { a_min: 8, b_min: 6 };
  }
}

/** 维度对应的提示词模板（统一使用 2_FissionExpand.md） */
const FISSION_PROMPT = 'sd2/2_FissionExpand';

/** 维度特定的扩展提示语 */
const DIMENSION_HINTS = {
  audience: `### 受众群体扩展规则

客群画像 = 身份特征 + 核心痛点 + 内容偏好 + 决策模式，四者组合形成可触达、可共鸣的人群画像。

**客群画像维度参考**：
- **身份特征**：年龄、职业、地域、生活阶段（学生/职场/宝妈/银发…）
- **核心痛点**：该人群在选购此类产品时的焦虑点、时间压力、品质担忧…
- **内容偏好**：信息密度偏好、表达风格喜好、信任来源（KOL/朋友/测评）
- **决策模式**：理性比对型、冲动种草型、口碑驱动型、品牌忠诚型

**生成要求**：
- tag：简洁有力（3-6字），如"都市白领"、"新生代妈妈"、"成分党护肤"
- detail：必须包含三个层次：
  1. 身份特征（是谁）
  2. 核心痛点（焦虑什么）
  3. 内容偏好（喜欢什么形式）

**detail 格式示例**：
"25-35岁职场女性，时间紧张效率至上，偏好短平快干货，对精致生活概念敏感，容易被职场形象塑造打动"

**差异化要求**：
客群之间要有明显差异，避免"年轻女性"和"都市女性"这种重叠

示例：种子["年轻女性"] → 扩展["都市白领", "美妆爱好者", "新生代妈妈", "学生党", "精致宝妈"]`,

  scene: `### 场景情境扩展规则

场景 = 时空信息 + 视觉元素 + 情绪氛围 + 产品结合点，能唤起观众的真实记忆和代入感。

**场景描述维度参考**：
- **时空信息**：时间（早/午/晚/深夜）+ 空间（室内/户外/通勤中）
- **视觉元素**：光线（自然光/暖光/冷光）、色调、道具、环境细节
- **情绪氛围**：放松/紧张/期待/治愈/仪式感/私密感
- **产品结合点**：场景与产品的自然关联，避免生硬植入

**生成要求**：
- tag：场景核心描述（3-6字），如"早起化妆间"、"周末闲暇时光"、"睡前护肤"
- detail：必须包含三个层次：
  1. 画面视觉（看到什么）
  2. 情绪氛围（感受什么）
  3. 产品结合点（如何自然融入）

**detail 格式示例**：
"清晨自然光透过窗帘，梳妆台前镜子映照，私密放松的氛围，护肤产品的天然切入点"

**差异化要求**：
场景之间要有明显差异，避免"居家"和"在家"这种同义；注重时间/空间/情绪的组合变化

示例：种子["居家"] → 扩展["早起化妆间", "周末闲暇时光", "睡前护肤", "午后咖啡角", "厨房料理时"]`,

  tone: `### 内容调性扩展规则

调性 = 情绪基调 + 节奏感 + 视觉风格，三者组合形成独特的观看体验和风格识别度。

**调性设计维度参考**：
- **情绪基调**：治愈/紧张/幽默/激昂/怀旧/甜蜜/反差/高级感
- **节奏感**：快节奏卡点/慢节奏氛围/呼吸感留白/高低起伏/叙事推进
- **视觉风格**：Vlog质感/胶片复古/极简干净/赛博朋克/新中式/电影感

**生成要求**：
- tag：精准传达风格（3-6字），如"治愈日常"、"卡点炫技"、"反差测评"
- detail：必须包含三个层次：
  1. 情绪基调（传递什么感受）
  2. 节奏特点（快/慢/呼吸感）
  3. 视觉特征（画面风格）

**detail 格式示例**：
"温暖柔和的情绪基调，慢节奏有呼吸感，自然光线+生活化镜头，Vlog真实质感"

**差异化要求**：
调性之间要有明显差异，避免"轻松"和"放松"这种同义重复
调性只描述风格/氛围，不要涉及视频结构（结构由 template 决定）

示例：种子["轻松活泼"] → 扩展["治愈日常", "反差搞笑", "卡点种草", "沉浸叙事", "闺蜜安利"]`,
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(['.jpeg', '.jpg', '.png', '.webp'].includes(ext) ? null : new Error('只支持 jpeg/jpg/png/webp'));
  },
});

function cartesianVariants(fission) {
  const audiences = fission.audiences || [''];
  const scenes = fission.scenes || [null];
  const tones = fission.tones || [null];
  const templateIds = fission.templateIds || [null];
  const platforms = fission.platforms || [''];
  const regions = fission.regions || [''];
  const durationTarget = fission.durationTarget ?? null;
  const toneDetails = fission.toneDetails || {};
  const out = [];
  for (const a of audiences) {
    for (const s of scenes) {
      for (const t of tones) {
        for (const tid of templateIds) {
          for (const p of platforms) {
            for (const r of regions) {
              out.push({
                target_audience: a,
                scene: s ?? '',
                tone: t ?? '',
                tone_detail: toneDetails[t] ?? '',
                template_id: tid ?? '',
                duration_target: durationTarget ?? 0,
                platform: p ?? '',
                region: r ?? '',
              });
            }
          }
        }
      }
    }
  }
  return out;
}

/** AI 联想响应 Schema：tag=短标签展示，detail=悬浮详情 */
const SUGGEST_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tag: { type: 'string', description: '短标签，3-10字，用于展示' },
          detail: { type: 'string', description: '详情说明，悬浮标签时展示' },
        },
        required: ['tag', 'detail'],
      },
    },
  },
  required: ['suggestions'],
};


/**
 * POST /api/fission/suggest
 * AI 联想扩展：种子 → N 个建议
 *
 * Body: {
 *   productAnalysis?: object,  // 商品分析结果（可选）
 *   seeds: string[],           // 种子（1-2 个）
 *   count?: number,            // 要生成几个，默认 5，范围 3-20
 *   dimension?: string,        // audience | scene | tone，默认 audience
 *   platforms?: string[],      // 目标平台（可选，用于上下文增强）
 *   regions?: string[]         // 目标地域（可选，用于上下文增强）
 * }
 */
router.post('/suggest', express.json(), async (req, res, next) => {
  try {
    const { productAnalysis, seeds, count = 5, dimension = 'audience', platforms = [], regions = [] } = req.body;

    // 有商品分析时允许 seeds 为空（AI 可从分析结果推断）；无分析时需至少一个种子
    const hasSeeds = seeds && Array.isArray(seeds) && seeds.length > 0;
    if (!hasSeeds && !productAnalysis) {
      return res.status(400).json({ error: 'seeds 必填，且至少一个种子；或先上传商品图并点击分析' });
    }
    const effectiveSeeds = hasSeeds ? seeds : [];

    const validDimensions = ['audience', 'scene', 'tone'];
    const dim = validDimensions.includes(dimension) ? dimension : 'audience';
    const cnt = Math.min(20, Math.max(3, parseInt(count, 10) || 5));

    const productStr = productAnalysis
      ? JSON.stringify(productAnalysis, null, 2)
      : '（无商品分析，请根据种子推断）';
    const seedsStr = Array.isArray(effectiveSeeds) ? effectiveSeeds.join('、') : String(effectiveSeeds || '');

    const dimensionHints = DIMENSION_HINTS[dim] || DIMENSION_HINTS.audience;
    const template = await getFilledTemplate(FISSION_PROMPT, {
      productStr,
      seedsStr,
      count: cnt,
      dimension: dim,
      dimensionHints,
      platformsStr: platforms.length > 0 ? platforms.join('、') : '未指定',
      regionsStr: regions.length > 0 ? regions.join('、') : '未指定',
    });

    const text = await callGeminiWithMedia({
      model: config.GEMINI_TEXT_MODEL || 'gemini-2.0-flash',
      systemPrompt: template.system,
      userPrompt: template.user,
      mediaParts: [],
      responseSchema: SUGGEST_SCHEMA,
      generationConfigOverrides: { temperature: 0.95 },
    });

    const parsed = parseJSONResponse(text, 'fission-suggest');
    const raw = parsed?.suggestions || [];
    // 兼容 tag/detail 与 value/reason
    const suggestions = raw.map((s) => ({
      tag: s.tag || s.value || '',
      detail: s.detail || s.reason || '',
    })).filter((s) => s.tag);

    res.json({ suggestions });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/fission/analyze-and-suggest
 * 商品分析 + 裂变预填建议（一步完成）
 *
 * multipart: productImage, productInfo?
 * 返回: { analysis: { ...productAnalysis, fission_suggestions: { audiences, scenes, tones } } }
 */
router.post('/analyze-and-suggest', upload.single('productImage'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '缺少商品图 productImage' });
    }

    const productInfo = req.body.productInfo || '';
    const base64 = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;

    console.log('[analyze-and-suggest] 开始商品分析...');
    const analysis = await analyzeProduct(base64, productInfo);

    // 提取 fission_suggestions
    const fissionSuggestions = analysis.fission_suggestions || {
      audiences: [],
      scenes: [],
      tones: [],
    };

    console.log(`[analyze-and-suggest] 分析完成，建议: 客群${fissionSuggestions.audiences.length}个, 场景${fissionSuggestions.scenes.length}个, 调性${fissionSuggestions.tones.length}个`);

    res.json({ analysis });
  } catch (err) {
    console.error('[analyze-and-suggest] 错误:', err);
    next(err);
  }
});

/**
 * POST /api/fission/start-with-upload
 * 上传商品图 + 创建项目 + 笛卡尔积预览（不自动启动 Pipeline）
 * multipart: productImage, name, productInfo, audiences, scenes?, tones?, templateIds?, platforms?, regions?, durationTarget?
 */
router.post('/start-with-upload', upload.single('productImage'), async (req, res, next) => {
  try {
    const name = req.body.name || `裂变 ${new Date().toLocaleDateString('zh-CN')}`;
    const productInfo = req.body.productInfo || '';
    let audiences = [];
    let scenes = [null];
    let tones = [null];
    let templateIds = [null];
    let platforms = [''];
    let regions = [''];
    let durationTarget = null;
    let audienceDetails = {};
    let sceneDetails = {};
    let toneDetails = {};
    try {
      if (req.body.audiences) audiences = JSON.parse(req.body.audiences);
      if (req.body.scenes) scenes = JSON.parse(req.body.scenes);
      if (req.body.tones) tones = JSON.parse(req.body.tones);
      if (req.body.templateIds) templateIds = JSON.parse(req.body.templateIds);
      if (req.body.platforms) platforms = JSON.parse(req.body.platforms);
      if (req.body.regions) regions = JSON.parse(req.body.regions);
      if (req.body.durationTarget) durationTarget = parseInt(req.body.durationTarget, 10);
      if (req.body.audienceDetails) audienceDetails = JSON.parse(req.body.audienceDetails);
      if (req.body.sceneDetails) sceneDetails = JSON.parse(req.body.sceneDetails);
      if (req.body.toneDetails) toneDetails = JSON.parse(req.body.toneDetails);
    } catch (e) {
      return res.status(400).json({ error: 'audiences/scenes/tones/templateIds/platforms/regions 需为 JSON 数组；Details 需为 JSON 对象' });
    }
    if (!Array.isArray(audiences)) audiences = [''];
    if (audiences.length === 0) audiences = [''];
    if (!req.file) return res.status(400).json({ error: '缺少商品图 productImage' });

    const projectId = randomUUID();
    const projectDir = path.join(config.PUBLIC_DIR, projectId);
    await fs.mkdir(projectDir, { recursive: true });
    const ext = path.extname(req.file.originalname) || '.png';
    await fs.writeFile(path.join(projectDir, `product${ext}`), req.file.buffer);
    const base64 = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
    await fs.writeFile(path.join(projectDir, 'product_base64.json'), JSON.stringify({ base64, mimeType: req.file.mimetype }));

    projectDAO.create({
      id: projectId,
      name,
      status: 'active',
      product_image_path: `/${projectId}/product${ext}`,
      product_info: productInfo,
      target_audience: audiences[0] || '',
      current_step: 1,
      workflow_mode: 'seedance',
    });

    const fissionConfig = { audiences, scenes, tones, templateIds, platforms, regions, durationTarget, audienceDetails, sceneDetails, toneDetails };
    const variantsData = cartesianVariants(fissionConfig);
    const totalVariants = variantsData.length;
    const maxVariants = config.CAMPAIGN_MAX_VARIANTS ?? 200;
    if (totalVariants > maxVariants) {
      return res.status(400).json({ error: `变体数 ${totalVariants} 超过上限 ${maxVariants}` });
    }

    variantDAO.createVariants(projectId, variantsData);
    variantDAO.updateProjectFission(projectId, {
      fission_config: fissionConfig,
      total_variants: totalVariants,
      completed_variants: 0,
      pipeline_status: null,
    });

    // 不再直接启动 Pipeline，返回待评估状态
    res.json({ projectId, name, totalVariants, status: 'pending_eval' });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/fission/evaluate
 * 变体预评估打分
 *
 * Body: { projectId: string }
 * 返回: { evaluations: Array<{ variant_id, combo, scores, total_score, tier, reason }> }
 */
router.post('/evaluate', express.json(), async (req, res, next) => {
  try {
    const { projectId } = req.body;
    if (!projectId) {
      return res.status(400).json({ error: 'projectId 必填' });
    }

    const project = projectDAO.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    // 获取商品分析结果
    const projectDir = path.join(config.PUBLIC_DIR, projectId);
    const analysisPath = path.join(projectDir, 'product_analysis.json');
    let productAnalysis = null;
    if (await fs.access(analysisPath).then(() => true).catch(() => false)) {
      productAnalysis = JSON.parse(await fs.readFile(analysisPath, 'utf-8'));
    } else {
      // 如果还没有分析，先进行分析
      const base64Path = path.join(projectDir, 'product_base64.json');
      if (await fs.access(base64Path).then(() => true).catch(() => false)) {
        const { base64 } = JSON.parse(await fs.readFile(base64Path, 'utf-8'));
        productAnalysis = await analyzeProduct(base64, project.product_info || '');
        await fs.writeFile(analysisPath, JSON.stringify(productAnalysis, null, 2));
      } else {
        return res.status(400).json({ error: '商品图不存在，请重新上传' });
      }
    }

    // 获取所有变体
    const variants = variantDAO.getVariantsByProject(projectId);
    if (variants.length === 0) {
      return res.status(400).json({ error: '没有变体需要评估' });
    }

    // 若所有变体已有 ai_score，直接从数据库返回（避免重复调用 AI，并验证持久化）
    const allHaveScore = variants.every((v) => v.ai_score != null && v.ai_score_detail != null);
    if (allHaveScore) {
      const evaluations = variants.map((v) => ({
        variant_id: v.id,
        combo: {
          target_audience: v.target_audience,
          scene: v.scene,
          tone: v.tone,
          template_id: v.template_id ?? '',
          platform: v.platform,
          region: v.region,
        },
        scores: v.ai_score_detail?.scores ?? { feasibility: 0, relevance: 0, creativity: 0, engagement: 0 },
        total_score: v.ai_score,
        tier: v.ai_score_detail?.tier ?? 'B',
        reason: v.ai_score_detail?.reason ?? '',
      }));
      console.log(`[evaluate] 项目 ${projectId} 从数据库恢复评估: ${evaluations.length} 个变体`);
      const savedSelection = parseEvaluationSelection(project.evaluation_selection);
      const tierConfig = parseTierConfig(project.tier_config);
      const filterState = parseFilterState(project.filter_state);
      return res.json({ evaluations, selectedIds: savedSelection, tierConfig, filterState });
    }

    // 分批评估配置：单批 10 个，并发不限（全部批次同时请求）
    const BATCH_SIZE = 10;

    const batches = [];
    for (let i = 0; i < variants.length; i += BATCH_SIZE) {
      batches.push(variants.slice(i, i + BATCH_SIZE));
    }
    console.log(`[evaluate] 共 ${variants.length} 个变体，分 ${batches.length} 批评估（并发不限）`);

    // 评估 Schema
    const evalSchema = {
      type: 'object',
      properties: {
        evaluations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              variant_index: { type: 'number' },
              scores: {
                type: 'object',
                properties: {
                  feasibility: { type: 'number' },
                  relevance: { type: 'number' },
                  creativity: { type: 'number' },
                  engagement: { type: 'number' },
                },
                required: ['feasibility', 'relevance', 'creativity', 'engagement'],
              },
              total_score: { type: 'number' },
              tier: { type: 'string', enum: ['A', 'B', 'C'] },
              reason: { type: 'string' },
            },
            required: ['variant_index', 'scores', 'total_score', 'tier', 'reason'],
          },
        },
      },
      required: ['evaluations'],
    };

    // 评估单个批次的函数
    const evaluateBatch = async (batch, batchIndex) => {
      const variantsStr = batch.map((v, idx) =>
        `${idx}. 客群: ${v.target_audience || '未指定'}, 场景: ${v.scene || '未指定'}, 调性: ${v.tone || '未指定'}, 平台: ${v.platform || '未指定'}, 地域: ${v.region || '未指定'}`
      ).join('\n');

      const template = await getFilledTemplate('sd2/0_VariantEvaluator', {
        product_name: productAnalysis.product_name || '未知产品',
        category: productAnalysis.category || '未知类别',
        selling_points: (productAnalysis.unique_selling_points || []).join('、') || '未指定',
        target_audience: productAnalysis.target_audience ? JSON.stringify(productAnalysis.target_audience) : '未指定',
        usage_scenarios: (productAnalysis.usage_scenarios || []).join('、') || '未指定',
        variants: variantsStr,
      });

      const text = await callGeminiWithMedia({
        model: config.GEMINI_TEXT_MODEL || 'gemini-2.0-flash',
        systemPrompt: template.system,
        userPrompt: template.user,
        mediaParts: [],
        responseSchema: evalSchema,
      });

      const parsed = parseJSONResponse(text, `variant-eval-batch-${batchIndex}`);
      return (parsed?.evaluations || []).map((e, idx) => {
        const variant = batch[e.variant_index ?? idx];
        if (!variant) return null;

        // 存储分数到数据库
        try {
          variantDAO.updateVariant(variant.id, {
            ai_score: e.total_score,
            ai_score_detail: {
              scores: e.scores,
              tier: e.tier,
              reason: e.reason,
            },
          });
          console.log(`[evaluate] 批次${batchIndex} 已写入 variant ${variant.id} ai_score=${e.total_score} tier=${e.tier}`);
        } catch (dbErr) {
          console.error(`[evaluate] 批次${batchIndex} 写入 variant ${variant.id} 失败:`, dbErr);
        }

        return {
          variant_id: variant.id,
          combo: {
            target_audience: variant.target_audience,
            scene: variant.scene,
            tone: variant.tone,
            template_id: variant.template_id ?? '',
            platform: variant.platform,
            region: variant.region,
          },
          scores: e.scores,
          total_score: e.total_score,
          tier: e.tier,
          reason: e.reason,
        };
      }).filter(Boolean);
    };

    // 并发执行所有批次，不限并发数（单批 10 个，全部同时请求）
    const batchResults = await Promise.all(
      batches.map((batch, idx) => evaluateBatch(batch, idx))
    );
    const evaluations = batchResults.flat();

    // 更新项目状态
    variantDAO.updateProjectFission(projectId, { pipeline_status: 'evaluated' });

    console.log(`[evaluate] 项目 ${projectId} 评估完成: ${evaluations.length} 个变体`);
    const proj = projectDAO.findById(projectId);
    const savedSelection = parseEvaluationSelection(proj?.evaluation_selection);
    const tierConfig = parseTierConfig(proj?.tier_config);
    const filterState = parseFilterState(proj?.filter_state);
    res.json({ evaluations, selectedIds: savedSelection, tierConfig, filterState });
  } catch (err) {
    console.error('[evaluate] 错误:', err);
    next(err);
  }
});

/**
 * PUT /api/fission/evaluation-selection
 * 保存 Step2 勾选 + 筛选状态，用于刷新后恢复
 *
 * Body: { projectId: string, selectedIds: string[], filterState?: Record<string, string[]> }
 * filterState: 各维度被取消选中的标签，如 { tier: ["C"], target_audience: ["某客群"] }
 * 返回: { success: boolean }
 */
router.put('/evaluation-selection', express.json(), async (req, res, next) => {
  try {
    const { projectId, selectedIds, filterState } = req.body;
    if (!projectId) {
      return res.status(400).json({ error: 'projectId 必填' });
    }
    if (!Array.isArray(selectedIds)) {
      return res.status(400).json({ error: 'selectedIds 必须为数组' });
    }
    const project = projectDAO.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }
    const validIds = selectedIds.filter((id) => typeof id === 'string');
    const updates = { evaluation_selection: JSON.stringify(validIds) };
    if (filterState != null && typeof filterState === 'object') {
      const sanitized = {};
      for (const [k, v] of Object.entries(filterState)) {
        if (Array.isArray(v) && v.every((x) => typeof x === 'string')) {
          sanitized[k] = v;
        }
      }
      updates.filter_state = Object.keys(sanitized).length > 0 ? JSON.stringify(sanitized) : null;
    }
    variantDAO.updateProjectFission(projectId, updates);
    return res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/fission/tier-config
 * 保存 Step2 分级策略（A/B/C 阈值），用于实时控制分级
 *
 * Body: { projectId: string, tierConfig: { a_min: number, b_min: number } }
 * 返回: { success: boolean }
 */
router.put('/tier-config', express.json(), async (req, res, next) => {
  try {
    const { projectId, tierConfig } = req.body;
    if (!projectId) {
      return res.status(400).json({ error: 'projectId 必填' });
    }
    const project = projectDAO.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }
    const a_min = typeof tierConfig?.a_min === 'number' ? Math.round(tierConfig.a_min * 10) / 10 : 8;
    const b_min = typeof tierConfig?.b_min === 'number' ? Math.round(tierConfig.b_min * 10) / 10 : 6;
    variantDAO.updateProjectFission(projectId, {
      tier_config: JSON.stringify({ a_min, b_min }),
    });
    return res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/fission/start-selected
 * 启动选中变体的 Pipeline
 *
 * Body: { projectId: string, selectedVariantIds: string[] }
 * 返回: { status: 'running', selectedCount: number }
 */
router.post('/start-selected', express.json(), async (req, res, next) => {
  try {
    const { projectId, selectedVariantIds } = req.body;
    if (!projectId) {
      return res.status(400).json({ error: 'projectId 必填' });
    }
    if (!Array.isArray(selectedVariantIds) || selectedVariantIds.length === 0) {
      return res.status(400).json({ error: 'selectedVariantIds 必填且非空' });
    }

    const project = projectDAO.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    // 更新选中变体的状态，未选中的标记为 skipped
    // 数据感知：如果变体已有 storyboard 数据，强制标记为 completed（不管之前状态是什么）
    const allVariants = variantDAO.getVariantsByProject(projectId);
    for (const v of allVariants) {
      if (selectedVariantIds.includes(v.id)) {
        // 已有完整数据 → 强制标记为 completed
        if (v.storyboard) {
          if (v.status !== 'completed') {
            console.log(`[fission] 变体 ${v.id} 已有数据但状态为 ${v.status}，校正为 completed`);
            variantDAO.updateVariant(v.id, { status: 'completed' });
          }
        } else if (v.status !== 'completed' && v.status !== 'running') {
          variantDAO.updateVariant(v.id, { status: 'pending' });
        }
      } else {
        variantDAO.updateVariant(v.id, { status: 'skipped' });
      }
    }

    // 启动 Pipeline
    console.log(`[fission] 启动生成: 项目 ${projectId}，选中 ${selectedVariantIds.length} 个变体`);
    pipelineOrchestrator.runSelectedVariants(projectId, selectedVariantIds).catch((e) =>
      console.error('[fission] Pipeline 异常:', e)
    );

    res.json({ status: 'running', selectedCount: selectedVariantIds.length });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
