/**
 * 裂变 Pipeline 编排器（v2：projectId 驱动）
 *
 * 串联共享步骤 + 并行裂变变体，调用 sd2Service 不修改其代码
 * 复用 projects 表，variants 挂 project_id
 */

const fs = require('fs').promises;
const path = require('path');
const config = require('../config');
const projectDAO = require('../db/projectDAO');
const variantDAO = require('../db/variantDAO');
const templateDAO = require('../db/templateDAO');
const { analyzeProduct } = require('./geminiService');
const sd2Service = require('./sd2Service');
const { buildStrategyParams, buildStoryboardParams } = require('./variantParamBuilder');

const activeTasks = new Set();

/** 获取项目目录路径 */
function getProjectDir(projectId) {
  return path.join(config.PUBLIC_DIR, projectId);
}

/** 带重试的包装（429/503 指数退避） */
async function withRetry(fn, { maxRetries = 3 } = {}) {
  let lastErr;
  for (let i = 0; i <= maxRetries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const isRetryable =
        err.message?.includes('429') ||
        err.message?.includes('503') ||
        err.message?.includes('Rate') ||
        err.message?.includes('resource exhausted');
      if (i < maxRetries && isRetryable) {
        const delay = 5000 * Math.pow(2, i) + Math.random() * 1000;
        console.log(`[pipeline] 重试 ${i + 1}/${maxRetries}，${(delay / 1000).toFixed(1)}s 后...`);
        await new Promise((r) => setTimeout(r, delay));
      } else {
        throw err;
      }
    }
  }
  throw lastErr;
}

/**
 * 核心：处理单个变体的工作函数
 * 统一管理锁定、状态机、断点续传与生成逻辑
 */
async function processVariant(projectId, variantId, sharedData, { startTime, totalTimeout, force = false }) {
  // 1. 并发锁：防止同一变体重复运行
  if (activeTasks.has(variantId)) {
    console.log(`[pipeline] 变体 ${variantId} 已在队列中，跳过重复执行`);
    return;
  }
  activeTasks.add(variantId);

  try {
    const proj = projectDAO.findById(projectId);
    if (proj?.pipeline_status === 'cancelled') return;
    if (Date.now() - (startTime || 0) > (totalTimeout || Infinity)) return;

    // 2. 状态检查与断点续传
    const v = variantDAO.getVariant(variantId);
    if (!v || v.status === 'skipped') return; // 绝对跳过排除的

    if (!force && v.status === 'completed' && v.storyboard) {
      console.log(`[pipeline] 变体 ${variantId} 已完成，跳过`);
      return;
    }

    console.log(`[pipeline] 开始处理变体 ${variantId} (状态: ${v.status}${force ? ', 强制重试' : ''})`);
    const variantProjectId = `${projectId}/variants/${variantId}`;
    const variantDir = path.join(config.PUBLIC_DIR, variantProjectId);
    await fs.mkdir(variantDir, { recursive: true });

    // 标记运行
    variantDAO.updateVariant(variantId, { status: 'running', started_at: Date.now(), error: null });

    // 3. 执行逻辑
    // 情况 A: 已有策略简报但无分镜且非强制模式 -> 从分镜开始
    if (!force && v.strategy_brief && !v.storyboard) {
      console.log(`[pipeline] 变体 ${variantId} 从分镜步骤恢复`);
      const storyParams = buildStoryboardParams(v, v.strategy_brief, sharedData);
      const storyResult = await withRetry(() =>
        sd2Service.generateStoryboard({ projectId: variantProjectId, ...storyParams })
      );
      variantDAO.updateVariant(variantId, {
        status: 'completed', storyboard: storyResult, completed_at: Date.now(),
      });
      variantDAO.saveVariantOutput(variantId, 'storyboard', storyResult);
    }
    // 情况 B: 完整流程 (或强制模式)
    else {
      const strategyParams = buildStrategyParams(v, sharedData);
      const strategyResult = await withRetry(() =>
        sd2Service.generateStrategyBrief({ projectId: variantProjectId, ...strategyParams })
      );
      variantDAO.updateVariant(variantId, { strategy_brief: strategyResult });
      variantDAO.saveVariantOutput(variantId, 'strategy_brief', strategyResult);

      const storyParams = buildStoryboardParams(v, strategyResult, sharedData);
      const storyResult = await withRetry(() =>
        sd2Service.generateStoryboard({ projectId: variantProjectId, ...storyParams })
      );
      variantDAO.updateVariant(variantId, {
        status: 'completed', storyboard: storyResult, completed_at: Date.now(),
      });
      variantDAO.saveVariantOutput(variantId, 'storyboard', storyResult);
    }
  } catch (err) {
    console.error(`[pipeline] 处理变体 ${variantId} 出错:`, err);
    variantDAO.updateVariant(variantId, {
      status: 'failed', error: err.message, completed_at: Date.now(),
    });
  } finally {
    activeTasks.delete(variantId);
    variantDAO.correctCompletedCount(projectId);
  }
}

/**
 * 运行项目 Pipeline
 * @param {string} projectId - 项目 ID
 */
async function runProjectPipeline(projectId) {
  const project = projectDAO.findById(projectId);
  if (!project) throw new Error('Project not found');

  const started = variantDAO.tryStartPipeline(projectId);
  if (!started) {
    console.log(`[pipeline] Project ${projectId} 已在运行或重复启动，跳过`);
    return;
  }

  const projectDir = getProjectDir(projectId);
  const startTime = Date.now();
  const totalTimeout = config.CAMPAIGN_TOTAL_TIMEOUT || 30 * 60 * 1000;
  const fissionConfig = (project.fission_config && typeof project.fission_config === 'string')
    ? JSON.parse(project.fission_config)
    : (project.fission_config || {});

  try {
    const sharedData = await prepareSharedData(projectId, project, projectDir, fissionConfig);

    // 并行处理：显式排除 skipped
    const allVariants = variantDAO.getVariantsByProject(projectId);
    const targetVariants = allVariants.filter(v => v.status !== 'skipped');
    const concurrency = config.CAMPAIGN_VARIANT_CONCURRENCY || 3;

    for (let i = 0; i < targetVariants.length; i += concurrency) {
      const chunk = targetVariants.slice(i, i + concurrency);
      await Promise.all(chunk.map((v) =>
        processVariant(projectId, v.id, sharedData, { startTime, totalTimeout })
      ));
    }

    reconcileProjectStatus(projectId);
  } catch (err) {
    console.error('[pipeline] Project Pipeline 异常:', err);
    variantDAO.updateProjectFission(projectId, { pipeline_status: 'failed' });
    throw err;
  }
}

/**
 * 准备视频解析、商品分析等共用数据
 */
async function prepareSharedData(projectId, project, projectDir, fissionConfig) {
  const sharedData = {
    productAnalysis: null,
    productImageBase64: null,
    productInfo: project.product_info || '',
    videoParse: null,
    ugcScript: null,
    templateVideoParse: null,
    preferredLanguage: null,
  };

  // 1. preferredLanguage
  const userInputPath = path.join(projectDir, 'user_input.json');
  if (await fs.access(userInputPath).then(() => true).catch(() => false)) {
    try {
      const userInput = JSON.parse(await fs.readFile(userInputPath, 'utf-8'));
      if (userInput.preferredLanguage) sharedData.preferredLanguage = userInput.preferredLanguage;
    } catch { /* ignore */ }
  }

  // 2. 商品分析
  const base64Path = path.join(projectDir, 'product_base64.json');
  if (await fs.access(base64Path).then(() => true).catch(() => false)) {
    const { base64 } = JSON.parse(await fs.readFile(base64Path, 'utf-8'));
    sharedData.productImageBase64 = base64;
  }
  if (!sharedData.productImageBase64) throw new Error('商品图不存在');

  const analysisPath = path.join(projectDir, 'product_analysis.json');
  if (await fs.access(analysisPath).then(() => true).catch(() => false)) {
    sharedData.productAnalysis = JSON.parse(await fs.readFile(analysisPath, 'utf-8'));
  } else {
    sharedData.productAnalysis = await withRetry(() =>
      analyzeProduct(sharedData.productImageBase64, sharedData.productInfo)
    );
    await fs.writeFile(analysisPath, JSON.stringify(sharedData.productAnalysis, null, 2));
  }

  // 3. 对标解析/UGC 剧本
  const templateIds = fissionConfig.templateIds || [];
  const refVideoPath = path.join(projectDir, 'reference_compressed.mp4');

  if (await fs.access(refVideoPath).then(() => true).catch(() => false)) {
    const res = await sd2Service.parseReferenceVideo({ projectId, videoPath: refVideoPath });
    sharedData.videoParse = res.video_parse;
  } else if (templateIds.length > 0) {
    const tpl = templateDAO.getTemplate(templateIds[0]);
    if (tpl?.video_parse) sharedData.templateVideoParse = tpl.video_parse;
  }

  if (!sharedData.videoParse && !sharedData.templateVideoParse) {
    const audience = fissionConfig.audiences?.[0] || '年轻消费者';
    sharedData.ugcScript = await sd2Service.generateUGCIdea({
      projectId,
      product: sharedData.productInfo || JSON.stringify(sharedData.productAnalysis),
      audience,
    });
  }
  return sharedData;
}

/** 统一校正项目整体状态 */
function reconcileProjectStatus(projectId) {
  const allVars = variantDAO.getVariantsByProject(projectId);
  const active = allVars.filter(x => x.status !== 'skipped');
  const allDone = active.every(x => x.status === 'completed' || x.status === 'failed');
  const proj = projectDAO.findById(projectId);

  const status = proj?.status === 'cancelled'
    ? 'cancelled'
    : (allDone ? 'completed' : 'running');

  variantDAO.updateProjectFission(projectId, { pipeline_status: status });
  console.log(`[pipeline] Project ${projectId} 状态校正 -> ${status}`);
}

function cancelPipeline(projectId) {
  variantDAO.updateProjectFission(projectId, { pipeline_status: 'cancelled' });
}

async function retryVariant(variantId) {
  const v = variantDAO.getVariant(variantId);
  if (!v) throw new Error('Variant not found');

  const projectId = v.project_id;
  const project = projectDAO.findById(projectId);
  if (!project) throw new Error('Project not found');

  // 更新共享数据并运行
  const projectDir = getProjectDir(projectId);
  const fissionConfig = (project.fission_config && typeof project.fission_config === 'string')
    ? JSON.parse(project.fission_config)
    : (project.fission_config || {});

  // 确保项目状态正常启动
  if (project.pipeline_status !== 'running') {
    variantDAO.updateProjectFission(projectId, { pipeline_status: 'running' });
  }

  // 异步执行处理变量
  (async () => {
    const sharedData = await prepareSharedData(projectId, project, projectDir, fissionConfig);
    await processVariant(projectId, variantId, sharedData, { startTime: Date.now(), force: true });
    reconcileProjectStatus(projectId);
  })().catch(e => console.error('[pipeline] Retry failed:', e));
}

/**
 * 运行选中变体的 Pipeline（用户筛选后）
 */
async function runSelectedVariants(projectId, selectedVariantIds) {
  const project = projectDAO.findById(projectId);
  if (!project) throw new Error('Project not found');

  const started = variantDAO.tryStartPipeline(projectId);
  if (!started) return;

  const projectDir = getProjectDir(projectId);
  const fissionConfig = (project.fission_config && typeof project.fission_config === 'string')
    ? JSON.parse(project.fission_config)
    : (project.fission_config || {});

  try {
    const sharedData = await prepareSharedData(projectId, project, projectDir, fissionConfig);

    // 严丝合缝过滤：只运行 selected 且非 skipped 的
    const allVariants = variantDAO.getVariantsByProject(projectId);
    const targetVariants = allVariants.filter(v => selectedVariantIds.includes(v.id) && v.status !== 'skipped');
    const concurrency = config.CAMPAIGN_VARIANT_CONCURRENCY || 3;

    for (let i = 0; i < targetVariants.length; i += concurrency) {
      const chunk = targetVariants.slice(i, i + concurrency);
      await Promise.all(chunk.map((v) =>
        processVariant(projectId, v.id, sharedData, { startTime: Date.now() })
      ));
    }

    reconcileProjectStatus(projectId);
  } catch (err) {
    console.error('[pipeline] runSelectedVariants 异常:', err);
    variantDAO.updateProjectFission(projectId, { pipeline_status: 'failed' });
  }
}

module.exports = {
  runProjectPipeline,
  cancelPipeline,
  retryVariant,
  getProjectDir,
  runSelectedVariants,
};
