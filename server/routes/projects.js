/**
 * 项目管理路由
 * 
 * API 端点：
 * - GET /api/projects - 项目列表（分页）
 * - GET /api/projects/:id - 项目详情
 * - PUT /api/projects/:id - 更新项目
 * - DELETE /api/projects/:id - 删除项目（逻辑删除）
 * - DELETE /api/projects/:id?hard=true - 物理删除
 * - GET /api/projects/:id/tasks - 项目任务列表
 * - POST /api/projects/:id/resume - 恢复项目
 */

const express = require('express');
const projectDAO = require('../db/projectDAO');
const taskDAO = require('../db/taskDAO');
const variantDAO = require('../db/variantDAO');
const pipelineOrchestrator = require('../services/pipelineOrchestrator');
const fs = require('fs');
const fsPromises = require('fs').promises;
const path = require('path');
const config = require('../config');

const router = express.Router();

/** 笛卡尔积生成变体组合（裂变维度：受众×场景×调性×模板×平台） */
function cartesianVariants(fission) {
  const audiences = fission.audiences || [''];
  const scenes = fission.scenes || [null];
  const tones = fission.tones || [null];
  const templateIds = fission.templateIds || [null];
  const platforms = fission.platforms || [''];
  const durationTarget = fission.durationTarget ?? null;

  const out = [];
  for (const a of audiences) {
    for (const s of scenes) {
      for (const t of tones) {
        for (const tid of templateIds) {
          for (const p of platforms) {
            out.push({
              target_audience: a,
              scene: s ?? '',
              tone: t ?? '',
              template_id: tid ?? '',
              duration_target: durationTarget ?? 0,
              platform: p ?? '',
            });
          }
        }
      }
    }
  }
  return out;
}

/** 笛卡尔积生成变体组合（含地域维度） */
function cartesianVariantsWithRegions(fission) {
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

/**
 * POST /api/projects/create-draft
 * 创建草稿项目（仅命名，无图片）— 命名后立即保存到数据库
 */
router.post('/create-draft', (req, res, next) => {
  try {
    const { name, workflowMode } = req.body;
    const { v4: uuidv4 } = require('uuid');
    const projectId = uuidv4();
    const projectName = (name || '').trim() || `新项目 ${new Date().toLocaleDateString('zh-CN')}`;
    const mode = (workflowMode === 'seedance' || workflowMode === 'classic') ? workflowMode : 'seedance';

    const projectDir = path.join(config.PUBLIC_DIR, projectId);
    fs.mkdirSync(projectDir, { recursive: true });
    fs.mkdirSync(path.join(projectDir, 'videos'), { recursive: true });

    projectDAO.create({
      id: projectId,
      name: projectName,
      status: 'active',
      product_image_path: null,
      product_info: null,
      target_audience: null,
      current_step: 1,
      workflow_mode: mode,
    });

    res.json({ projectId, name: projectName });
  } catch (err) {
    console.error('[projects] POST /api/projects/create-draft 错误:', err);
    next(err);
  }
});

/**
 * GET /api/projects
 * 项目列表（支持分页和状态筛选）
 */
router.get('/', (req, res) => {
  try {
    const { status, page = '1', limit = '20' } = req.query;

    const result = projectDAO.findAll({
      status: status || undefined,
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
    });

    res.json(result);
  } catch (error) {
    console.error('[projects] GET /api/projects 错误:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * 安全读取 JSON 文件
 */
function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

/**
 * GET /api/projects/:id/product-image
 * 返回产品图片（用于恢复时加载，支持开发环境代理）
 * 必须放在 /:id 之前
 */
router.get('/:id/product-image', (req, res, next) => {
  try {
    const { id } = req.params;
    const projectDir = path.join(config.PUBLIC_DIR, id);

    const productBase64 = readJsonSafe(path.join(projectDir, 'product_base64.json'));
    if (productBase64?.base64) {
      const base64 = productBase64.base64;
      const matches = base64.match(/^data:([^;]+);base64,(.+)$/);
      const contentType = matches ? matches[1] : 'image/png';
      const data = Buffer.from(matches ? matches[2] : base64, 'base64');
      res.set('Cache-Control', 'no-store');
      res.type(contentType);
      return res.send(data);
    }

    const files = fs.existsSync(projectDir) ? fs.readdirSync(projectDir) : [];
    const productFile = files.find((f) => f.startsWith('product') && /\.(png|jpg|jpeg|webp)$/i.test(f));
    if (productFile) {
      const filePath = path.join(projectDir, productFile);
      res.set('Cache-Control', 'no-store');
      return res.sendFile(filePath);
    }

    res.status(404).json({ error: '产品图片不存在' });
  } catch (err) {
    console.error('[projects] GET /api/projects/:id/product-image 错误:', err);
    next(err);
  }
});

/**
 * GET /api/projects/:id/product-analysis
 * 获取商品分析结果（若已存在，用于联想时传入，避免重复分析）
 */
router.get('/:id/product-analysis', (req, res, next) => {
  try {
    const { id } = req.params;
    const projectDir = path.join(config.PUBLIC_DIR, id);
    const analysis = readJsonSafe(path.join(projectDir, 'product_analysis.json'))
      || readJsonSafe(path.join(projectDir, 'analysis.json'));
    if (!analysis) {
      return res.status(404).json({ error: '商品分析不存在，请先上传商品图并等待分析完成' });
    }
    res.json({ analysis });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/projects/:id/product-analysis
 * 保存用户编辑后的商品分析结果（覆盖 product_analysis.json）
 */
router.put('/:id/product-analysis', (req, res, next) => {
  try {
    const { id } = req.params;
    const { analysis } = req.body;
    if (!analysis || typeof analysis !== 'object') {
      return res.status(400).json({ error: '缺少有效的 analysis 对象' });
    }
    const projectDir = path.join(config.PUBLIC_DIR, id);
    if (!fs.existsSync(projectDir)) {
      return res.status(404).json({ error: '项目不存在' });
    }
    const analysisPath = path.join(projectDir, 'product_analysis.json');
    fs.writeFileSync(analysisPath, JSON.stringify(analysis, null, 2));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/projects/:id/load
 * 读取项目完整状态（用于断点续传、恢复编辑）
 * 必须放在 /:id 之前，否则会匹配到 id=load
 */
router.get('/:id/load', (req, res, next) => {
  try {
    const { id } = req.params;

    const project = projectDAO.findById(id);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    const projectDir = path.join(config.PUBLIC_DIR, id);

    let productImageUrl = null;
    const productBase64 = readJsonSafe(path.join(projectDir, 'product_base64.json'));
    if (productBase64?.base64) {
      productImageUrl = productBase64.base64;
    } else if (fs.existsSync(projectDir)) {
      const files = fs.readdirSync(projectDir);
      const productFile = files.find((f) => f.startsWith('product') && /\.(png|jpg|jpeg|webp)$/i.test(f));
      if (productFile) productImageUrl = `/${id}/${productFile}`;
    }

    const userInput = readJsonSafe(path.join(projectDir, 'user_input.json')) || {};
    const productName = userInput.productName || '';
    const productInfo = userInput.productInfo || project.product_info || '';
    const targetAudience = userInput.targetAudience || project.target_audience || '';

    const sd2VideoParse = readJsonSafe(path.join(projectDir, 'sd2_video_parse.json'));
    const sd2UgcIdea = readJsonSafe(path.join(projectDir, 'sd2_ugc_idea.json'));
    const sd2StrategyBrief = readJsonSafe(path.join(projectDir, 'sd2_strategy_brief.json'));
    const sd2Storyboard = readJsonSafe(path.join(projectDir, 'sd2_storyboard.json'));
    const referenceMeta = readJsonSafe(path.join(projectDir, 'reference_meta.json'));

    const sd2 = {};
    // 兼容两种格式：{ video_parse: {...} } 或直接为内层对象 { content_type, shots, ... }
    if (sd2VideoParse) {
      const vp = sd2VideoParse.video_parse || (sd2VideoParse.content_type || sd2VideoParse.shots ? sd2VideoParse : null);
      if (vp) {
        sd2.videoParse = vp;
        if (sd2VideoParse.vlm_fps_used != null) sd2.vlmFpsUsed = sd2VideoParse.vlm_fps_used;
      }
    }
    if (sd2UgcIdea) {
      sd2.ugcIdea = { topic: sd2UgcIdea.topic, script: sd2UgcIdea.script, visual_cues: sd2UgcIdea.visual_cues || [] };
    }
    if (sd2StrategyBrief?.strategy_brief) {
      sd2.strategyBrief = sd2StrategyBrief.strategy_brief;
      sd2.sd2Prompt = sd2StrategyBrief.strategy_brief?.sd2_prompt;
    }
    if (sd2Storyboard) {
      sd2.storyboard = { blocks: sd2Storyboard.blocks || [], total_shot_count: sd2Storyboard.total_shot_count };
    }
    if (referenceMeta) {
      sd2.referenceVideo = `/${id}/reference_compressed.mp4`;
      sd2.referenceMeta = { duration: referenceMeta.duration, type: referenceMeta.type };
    }

    const hasSd2Files = sd2VideoParse || sd2UgcIdea || sd2StrategyBrief;
    // 优先使用数据库保存的模式，兼容旧项目（无 workflow_mode 时默认快速模式，有 sd2 文件则推断为 seedance）
    const workflowMode = (project.workflow_mode === 'seedance' || project.workflow_mode === 'classic')
      ? project.workflow_mode
      : (hasSd2Files ? 'seedance' : 'seedance');

    let currentStep = project.current_step || 1;
    if (workflowMode === 'seedance') {
      if (sd2Storyboard?.blocks?.length) currentStep = 5; // 已完成分镜，下次进入操作指引
      else if (sd2StrategyBrief) currentStep = 3;
      else if (sd2VideoParse || sd2UgcIdea) currentStep = 2;
      else if (referenceMeta) currentStep = 2; // 有压缩视频但解析未完成，应在 Step 2 以便重新解析
      else if (productImageUrl) currentStep = 1;
    }

    res.json({
      projectId: id,
      project,
      productImageUrl,
      productName,
      productInfo,
      targetAudience,
      projectName: project.name,
      sd2: Object.keys(sd2).length ? sd2 : undefined,
      workflowMode,
      currentStep,
    });
  } catch (err) {
    console.error('[projects] GET /api/projects/:id/load 错误:', err);
    next(err);
  }
});

/**
 * GET /api/projects/:id/variants
 * 获取项目下所有裂变变体（用于结果表格、轮询）
 */
router.get('/:id/variants', (req, res, next) => {
  try {
    const { id } = req.params;
    const project = projectDAO.findById(id);
    if (!project) return res.status(404).json({ error: '项目不存在' });
    const variants = variantDAO.getVariantsByProject(id);

    // 数据感知状态校正：如果变体已有 storyboard 数据但状态不是 completed，自动修复
    let reconciled = 0;
    for (const v of variants) {
      if (v.storyboard && v.status !== 'completed' && v.status !== 'skipped') {
        variantDAO.updateVariant(v.id, { status: 'completed', completed_at: Date.now() });
        v.status = 'completed';
        reconciled++;
      }
    }
    if (reconciled > 0) {
      console.log(`[projects] 自动校正 ${reconciled} 个变体状态 → completed（已有 storyboard 数据）`);
      variantDAO.correctCompletedCount(id);
    }

    // 项目级状态校正：如果所有活跃变体都已完成/失败，但 pipeline_status 还是 running，修正它
    const activeVariants = variants.filter(v => v.status !== 'skipped');
    const allDone = activeVariants.length > 0 && activeVariants.every(v => v.status === 'completed' || v.status === 'failed');
    if (allDone && project.pipeline_status === 'running') {
      console.log(`[projects] 项目 ${id} 所有变体已完成，pipeline_status 校正 running → completed`);
      variantDAO.updateProjectFission(id, { pipeline_status: 'completed' });
      project.pipeline_status = 'completed';
    }

    const fissionConfig = (project.fission_config && typeof project.fission_config === 'string')
      ? JSON.parse(project.fission_config)
      : (project.fission_config || {});

    // 重新读取项目以获取校正后的 completed_variants
    const updatedProject = reconciled > 0 ? projectDAO.findById(id) : project;
    res.json({
      variants,
      project: {
        name: updatedProject.name,
        pipeline_status: updatedProject.pipeline_status || project.pipeline_status,
        total_variants: updatedProject.total_variants,
        completed_variants: updatedProject.completed_variants,
        fission_config: fissionConfig,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/projects/:id/fission-draft
 * 保存裂变草稿（客群/场景/调性/平台/地域），刷新后不丢失
 * Body: { fissionConfig: { audiences, scenes?, tones?, templateIds?, platforms?, regions?, audienceDetails?, sceneDetails?, toneDetails? } }
 */
router.put('/:id/fission-draft', (req, res, next) => {
  try {
    const { id } = req.params;
    const { fissionConfig } = req.body;

    const project = projectDAO.findById(id);
    if (!project) return res.status(404).json({ error: '项目不存在' });
    if (!fissionConfig || typeof fissionConfig !== 'object') {
      return res.status(400).json({ error: '缺少 fissionConfig' });
    }

    const audiences = Array.isArray(fissionConfig.audiences) && fissionConfig.audiences.length > 0
      ? fissionConfig.audiences
      : [''];
    const scenes = fissionConfig.scenes ?? [null];
    const tones = fissionConfig.tones ?? [null];
    const templateIds = fissionConfig.templateIds ?? [null];
    const platforms = fissionConfig.platforms ?? [''];
    const regions = fissionConfig.regions ?? [''];
    const audienceDetails = fissionConfig.audienceDetails ?? {};
    const sceneDetails = fissionConfig.sceneDetails ?? {};
    const toneDetails = fissionConfig.toneDetails ?? {};
    const configObj = { audiences, scenes, tones, templateIds, platforms, regions, audienceDetails, sceneDetails, toneDetails };

    variantDAO.updateProjectFission(id, { fission_config: configObj });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/projects/:id/start-pipeline
 * 创建裂变变体（需已上传商品图，body 传 fissionConfig）
 * 不自动启动 Pipeline，由用户在 Step 2 评估筛选后手动启动
 * Body: { fissionConfig: { audiences, scenes?, tones?, templateIds?, durationTarget? } }
 */
router.post('/:id/start-pipeline', (req, res, next) => {
  try {
    const { id } = req.params;
    const { fissionConfig } = req.body;

    const project = projectDAO.findById(id);
    if (!project) return res.status(404).json({ error: '项目不存在' });

    const base64Path = path.join(config.PUBLIC_DIR, id, 'product_base64.json');
    if (!fs.existsSync(base64Path)) {
      return res.status(400).json({ error: '请先上传商品图' });
    }

    if (!fissionConfig) return res.status(400).json({ error: '缺少 fissionConfig' });

    const audiences = Array.isArray(fissionConfig.audiences) && fissionConfig.audiences.length > 0
      ? fissionConfig.audiences
      : [''];
    const scenes = fissionConfig.scenes ?? [null];
    const tones = fissionConfig.tones ?? [null];
    const templateIds = fissionConfig.templateIds ?? [null];
    const platforms = fissionConfig.platforms ?? [''];
    const regions = fissionConfig.regions ?? [''];
    const durationTarget = fissionConfig.durationTarget ?? null;
    const audienceDetails = fissionConfig.audienceDetails ?? {};
    const sceneDetails = fissionConfig.sceneDetails ?? {};
    const toneDetails = fissionConfig.toneDetails ?? {};
    const configObj = { audiences, scenes, tones, templateIds, platforms, regions, durationTarget, audienceDetails, sceneDetails, toneDetails };

    // 修正笛卡尔积函数调用，传入 regions
    const variantsData = cartesianVariantsWithRegions(configObj);
    const totalVariants = variantsData.length;
    const maxVariants = config.CAMPAIGN_MAX_VARIANTS ?? 200;
    if (totalVariants > maxVariants) {
      return res.status(400).json({ error: `变体数 ${totalVariants} 超过上限 ${maxVariants}` });
    }

    variantDAO.deleteVariantsByProject(id);
    variantDAO.createVariants(id, variantsData);
    variantDAO.updateProjectFission(id, {
      fission_config: configObj,
      total_variants: totalVariants,
      completed_variants: 0,
      pipeline_status: null, // 等待评估
    });

    // 不再自动启动 Pipeline，由用户在 Step 2 评估筛选后手动启动
    res.json({ projectId: id, totalVariants, status: 'pending_eval' });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/projects/:id/cancel
 * 取消裂变 Pipeline
 */
router.post('/:id/cancel', (req, res, next) => {
  try {
    const { id } = req.params;
    const project = projectDAO.findById(id);
    if (!project) return res.status(404).json({ error: '项目不存在' });
    pipelineOrchestrator.cancelPipeline(id);
    res.json({ success: true, status: 'cancelled' });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/projects/:id/retry-failed
 * 重跑所有失败的变体
 */
router.post('/:id/retry-failed', async (req, res, next) => {
  try {
    const { id } = req.params;
    const project = projectDAO.findById(id);
    if (!project) return res.status(404).json({ error: '项目不存在' });
    const variants = variantDAO.getVariantsByProject(id).filter((x) => x.status === 'failed');
    for (const v of variants) {
      pipelineOrchestrator.retryVariant(v.id).catch((e) => console.error('[projects] retry-failed:', e));
    }
    res.json({ success: true, retryCount: variants.length });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/projects/:id/variants/:variantId/retry
 * 重跑单个变体
 */
router.post('/:id/variants/:variantId/retry', async (req, res, next) => {
  try {
    const { id, variantId } = req.params;
    const v = variantDAO.getVariant(variantId);
    if (!v || v.project_id !== id) return res.status(404).json({ error: '变体不存在' });
    await pipelineOrchestrator.retryVariant(variantId);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/projects/:id/variants/:variantId
 * 删除单个变体
 */
router.delete('/:id/variants/:variantId', async (req, res, next) => {
  try {
    const { id, variantId } = req.params;
    const v = variantDAO.getVariant(variantId);
    if (!v || v.project_id !== id) return res.status(404).json({ error: '变体不存在' });

    variantDAO.deleteVariant(variantId);
    variantDAO.correctCompletedCount(id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * 从目标客群文本推断语言（用于对白/台词匹配）
 * 含中文 → zh-CN；否则默认 en-US
 */
function inferLanguageFromAudience(text) {
  if (!text || typeof text !== 'string') return 'en-US';
  if (/[\u4e00-\u9fa5]/.test(text)) return 'zh-CN';
  return 'en-US';
}

/**
 * GET /api/projects/:id
 * 项目详情（包含任务列表和统计信息）
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const project = projectDAO.findById(id);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    // 获取项目任务列表
    const tasks = taskDAO.findByProject(id);

    // 统计信息
    const stats = {
      total: tasks.length,
      pending: tasks.filter(t => t.status === 'pending').length,
      running: tasks.filter(t => t.status === 'running').length,
      completed: tasks.filter(t => t.status === 'completed').length,
      failed: tasks.filter(t => t.status === 'failed').length,
    };

    res.json({
      project,
      tasks,
      stats,
    });
  } catch (error) {
    console.error(`[projects] GET /api/projects/${req.params.id} 错误:`, error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * PUT /api/projects/:id
 * 更新项目（支持 name、status、productInfo、targetAudience）
 * 当传入 productInfo/targetAudience 时，同步写入 user_input.json 并推断 preferredLanguage
 */
router.put('/:id', (req, res) => {
  try {
    const { id } = req.params;
    const { name, status, productName, productInfo, targetAudience, workflowMode } = req.body;

    const project = projectDAO.findById(id);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    const updates = {};
    if (name !== undefined) updates.name = name;
    if (status !== undefined) updates.status = status;
    if (workflowMode === 'seedance' || workflowMode === 'classic') updates.workflow_mode = workflowMode;

    // 若传入 productName/productInfo/targetAudience，同步到 user_input.json（供 SD2 下游使用）
    if (productName !== undefined || productInfo !== undefined || targetAudience !== undefined) {
      const projectDir = path.join(config.PUBLIC_DIR, id);
      const userInputPath = path.join(projectDir, 'user_input.json');
      let userInput = readJsonSafe(userInputPath) || {};
      if (productName !== undefined) userInput.productName = productName;
      if (productInfo !== undefined) userInput.productInfo = productInfo;
      if (targetAudience !== undefined) {
        userInput.targetAudience = targetAudience;
        userInput.preferredLanguage = inferLanguageFromAudience(targetAudience);
      }
      fs.mkdirSync(projectDir, { recursive: true });
      fs.writeFileSync(userInputPath, JSON.stringify(userInput, null, 2));
      // product_info 存合并值（productName + productInfo），供下游 Pipeline 使用
      updates.product_info = [userInput.productName, userInput.productInfo].filter(Boolean).join('\n');
      if (targetAudience !== undefined) updates.target_audience = targetAudience;
    }

    const updated = projectDAO.update(id, updates);
    res.json(updated);
  } catch (error) {
    console.error(`[projects] PUT /api/projects/${req.params.id} 错误:`, error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/projects/:id
 * 删除项目
 * - 默认逻辑删除（status='deleted'）
 * - ?hard=true 物理删除（删除 DB 记录和文件）
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { hard } = req.query;

    const project = projectDAO.findById(id);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    if (hard === 'true') {
      // 物理删除
      // 1. 取消该项目所有 running 任务（这里简化处理，实际应该通过 TaskQueue）
      const runningTasks = taskDAO.findByProject(id, { status: 'running' });
      for (const task of runningTasks) {
        taskDAO.update(task.id, { status: 'failed', error: '项目已删除' });
      }

      // 2. 删除所有任务记录
      const deletedTasksCount = taskDAO.deleteByProject(id);

      // 3. 删除项目记录
      const deleted = projectDAO.hardDelete(id);

      // 4. 删除项目文件夹
      const projectDir = path.join(config.PUBLIC_DIR, id);
      let freedBytes = 0;
      try {
        // 计算文件夹大小
        const stats = await getDirSize(projectDir);
        freedBytes = stats.size;

        // 删除文件夹
        await fsPromises.rm(projectDir, { recursive: true, force: true });
      } catch (error) {
        // 文件夹可能不存在，忽略错误
        console.warn(`[projects] 删除项目文件夹失败: ${error.message}`);
      }

      res.json({
        deleted: true,
        freedBytes,
        deletedTasksCount,
      });
    } else {
      // 逻辑删除
      const updated = projectDAO.update(id, { status: 'deleted' });
      res.json(updated);
    }
  } catch (error) {
    console.error(`[projects] DELETE /api/projects/${req.params.id} 错误:`, error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/projects/:id/tasks
 * 项目任务列表
 */
router.get('/:id/tasks', (req, res) => {
  try {
    const { id } = req.params;
    const { status, type } = req.query;

    const project = projectDAO.findById(id);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    const tasks = taskDAO.findByProject(id, {
      status: status || undefined,
      type: type || undefined,
    });

    res.json({ tasks });
  } catch (error) {
    console.error(`[projects] GET /api/projects/${req.params.id}/tasks 错误:`, error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/projects/:id/resume
 * 恢复项目到上次工作步骤
 */
router.post('/:id/resume', (req, res) => {
  try {
    const { id } = req.params;

    const project = projectDAO.findById(id);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    // 恢复逻辑：返回项目的当前步骤和状态
    // 前端可以根据这些信息恢复到对应步骤
    res.json({
      projectId: id,
      currentStep: project.current_step,
      project,
    });
  } catch (error) {
    console.error(`[projects] POST /api/projects/${req.params.id}/resume 错误:`, error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * 计算目录大小（递归）
 * @param {string} dirPath - 目录路径
 * @returns {Promise<{size: number, files: number}>}
 */
async function getDirSize(dirPath) {
  let totalSize = 0;
  let fileCount = 0;

  try {
    const entries = await fsPromises.readdir(dirPath, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);

      if (entry.isDirectory()) {
        const subDirStats = await getDirSize(fullPath);
        totalSize += subDirStats.size;
        fileCount += subDirStats.files;
      } else {
        const stats = await fsPromises.stat(fullPath);
        totalSize += stats.size;
        fileCount++;
      }
    }
  } catch (error) {
    // 忽略错误
  }

  return { size: totalSize, files: fileCount };
}

module.exports = router;
