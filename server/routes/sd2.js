/**
 * SD2 API 路由
 *
 * 端点：
 * - POST /api/sd2/preprocess - 上传并压缩视频
 * - POST /api/sd2/video-parse - 解析对标视频（VLM）
 * - POST /api/sd2/ugc-idea - 生成 UGC 创意
 * - POST /api/sd2/strategy-brief - 生成策略简报
 * - POST /api/sd2/storyboard - 生成分镜指令
 */

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const config = require('../config');
const sd2Service = require('../services/sd2Service');
const videoProcessor = require('../services/videoProcessor');
const projectDAO = require('../db/projectDAO');

const router = express.Router();

// ============================================================
// Multer 配置（视频上传）
// ============================================================

// 临时存储配置
const tempStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const tempDir = path.join(os.tmpdir(), 'ugcflow-uploads');
    fs.mkdirSync(tempDir, { recursive: true });
    cb(null, tempDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname) || '.mp4';
    cb(null, `video-${uniqueSuffix}${ext}`);
  },
});

// 视频上传配置
const videoUpload = multer({
  storage: tempStorage,
  limits: {
    fileSize: 500 * 1024 * 1024, // 最大 500MB
  },
  fileFilter: (req, file, cb) => {
    // 允许的视频格式
    const allowedMimes = [
      'video/mp4',
      'video/quicktime', // .mov
      'video/x-msvideo', // .avi
      'video/x-matroska', // .mkv
      'video/webm',
    ];

    const allowedExts = ['.mp4', '.mov', '.avi', '.mkv', '.webm'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowedMimes.includes(file.mimetype) || allowedExts.includes(ext)) {
      return cb(null, true);
    }

    cb(new Error(`不支持的视频格式: ${file.mimetype || ext}。支持: mp4, mov, avi, mkv, webm`));
  },
});

// ============================================================
// POST /api/sd2/preprocess - 上传并压缩视频
// ============================================================

router.post('/preprocess', videoUpload.single('video'), async (req, res, next) => {
  try {
    const { projectId } = req.body;

    if (!projectId) {
      return res.status(400).json({ error: '缺少 projectId' });
    }

    if (!req.file) {
      return res.status(400).json({ error: '缺少视频文件' });
    }

    // 检查项目是否存在
    const project = projectDAO.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    console.log(`[sd2] 预处理视频: projectId=${projectId}, file=${req.file.originalname}, size=${(req.file.size / 1024 / 1024).toFixed(2)}MB`);

    // 执行压缩（使用 videoProcessor 服务）
    const result = await videoProcessor.preprocessUploadedVideo({
      projectId,
      inputPath: req.file.path,
    });

    // 清理临时文件
    try {
      fs.unlinkSync(req.file.path);
    } catch (e) {
      console.warn('[sd2] 清理临时文件失败:', e.message);
    }

    // 更新项目状态
    projectDAO.update(projectId, {
      sd2_video_parse_path: `${projectId}/reference_compressed.mp4`,
    });

    res.json({
      success: true,
      type: 'video',
      duration: result.duration,
      originalDuration: result.originalDuration,
      compressed: result.compressed,
      trimmed: result.trimmed,
      sizeMB: Math.round(result.sizeMB * 100) / 100,
      videoUrl: result.videoUrl,
    });
  } catch (err) {
    // 清理临时文件
    if (req.file?.path) {
      try {
        fs.unlinkSync(req.file.path);
      } catch (e) { /* ignore */ }
    }
    next(err);
  }
});

// ============================================================
// POST /api/sd2/video-parse - 解析对标视频（VLM）
// ============================================================

router.post('/video-parse', async (req, res, next) => {
  try {
    const { projectId, videoFps } = req.body;

    if (!projectId) {
      return res.status(400).json({ error: '缺少 projectId' });
    }

    // 检查项目是否存在
    const project = projectDAO.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    console.log(`[sd2] 视频解析: projectId=${projectId}, fps=${videoFps || 'default'}`);

    // 执行 VLM 解析（默认使用 reference_compressed.mp4）
    const result = await sd2Service.parseReferenceVideo({
      projectId,
      videoPath: 'reference_compressed.mp4',
      videoFps: videoFps ? parseInt(videoFps, 10) : undefined,
    });

    res.json({
      success: true,
      videoParse: result.video_parse,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// POST /api/sd2/ugc-idea - 生成 UGC 创意（无视频时）
// ============================================================

router.post('/ugc-idea', async (req, res, next) => {
  try {
    const { projectId } = req.body;

    if (!projectId) {
      return res.status(400).json({ error: '缺少 projectId' });
    }

    // 获取项目信息
    const project = projectDAO.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    // 读取商品信息
    const projectDir = path.join(config.PUBLIC_DIR, projectId);
    const userInputPath = path.join(projectDir, 'user_input.json');
    let productInfo = project.product_info || '';
    let audience = project.target_audience || 'general audience';

    try {
      if (fs.existsSync(userInputPath)) {
        const userInput = JSON.parse(fs.readFileSync(userInputPath, 'utf-8'));
        productInfo = userInput.productInfo || productInfo;
        audience = userInput.targetAudience || audience;
      }
    } catch (e) {
      console.warn('[sd2] 读取 user_input.json 失败:', e.message);
    }

    console.log(`[sd2] UGC 创意生成: projectId=${projectId}`);

    const result = await sd2Service.generateUGCIdea({
      projectId,
      product: productInfo,
      audience,
    });

    res.json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// POST /api/sd2/strategy-brief - 生成策略简报
// ============================================================

router.post('/strategy-brief', async (req, res, next) => {
  try {
    const { projectId, videoParse, ugcScript } = req.body;

    if (!projectId) {
      return res.status(400).json({ error: '缺少 projectId' });
    }

    // 获取项目信息
    const project = projectDAO.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    // 读取商品信息
    const projectDir = path.join(config.PUBLIC_DIR, projectId);
    const userInputPath = path.join(projectDir, 'user_input.json');
    const base64Path = path.join(projectDir, 'product_base64.json');

    let productInfo = project.product_info || '';
    let audience = project.target_audience || 'general audience';
    let productImageBase64 = null;
    let defaultLanguage = 'zh-CN';

    try {
      if (fs.existsSync(userInputPath)) {
        const userInput = JSON.parse(fs.readFileSync(userInputPath, 'utf-8'));
        productInfo = userInput.productInfo || productInfo;
        audience = userInput.targetAudience || audience;
        defaultLanguage = userInput.preferredLanguage || defaultLanguage;
      }
    } catch (e) {
      console.warn('[sd2] 读取 user_input.json 失败:', e.message);
    }

    try {
      if (fs.existsSync(base64Path)) {
        const base64Data = JSON.parse(fs.readFileSync(base64Path, 'utf-8'));
        productImageBase64 = base64Data.base64;
      }
    } catch (e) {
      console.warn('[sd2] 读取 product_base64.json 失败:', e.message);
    }

    // 如果传入了 videoParse 或 ugcScript，使用传入的；否则从文件读取
    let videoParseData = videoParse;
    let ugcScriptData = ugcScript;

    if (!videoParseData) {
      const videoParsePath = path.join(projectDir, 'video_parse.json');
      if (fs.existsSync(videoParsePath)) {
        videoParseData = JSON.parse(fs.readFileSync(videoParsePath, 'utf-8'));
      }
    }

    if (!ugcScriptData) {
      const ugcScriptPath = path.join(projectDir, 'ugc_script.json');
      if (fs.existsSync(ugcScriptPath)) {
        ugcScriptData = JSON.parse(fs.readFileSync(ugcScriptPath, 'utf-8'));
      }
    }

    console.log(`[sd2] 策略简报生成: projectId=${projectId}`);

    const result = await sd2Service.generateStrategyBrief({
      projectId,
      product: productInfo,
      audience,
      videoParse: videoParseData,
      ugcScript: ugcScriptData,
      productImageBase64,
      defaultLanguage,
    });

    res.json({
      success: true,
      strategyBrief: result,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// POST /api/sd2/storyboard - 生成分镜指令
// ============================================================

router.post('/storyboard', async (req, res, next) => {
  try {
    const { projectId, mode = 'text', durationSec = 15 } = req.body;

    if (!projectId) {
      return res.status(400).json({ error: '缺少 projectId' });
    }

    // 获取项目信息
    const project = projectDAO.findById(projectId);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }

    const projectDir = path.join(config.PUBLIC_DIR, projectId);

    // 读取策略简报
    const strategyBriefPath = path.join(projectDir, 'strategy_brief.json');
    if (!fs.existsSync(strategyBriefPath)) {
      return res.status(400).json({ error: '请先生成策略简报' });
    }

    const strategyBrief = JSON.parse(fs.readFileSync(strategyBriefPath, 'utf-8'));

    // 读取商品图
    const base64Path = path.join(projectDir, 'product_base64.json');
    let productImageBase64 = null;
    try {
      if (fs.existsSync(base64Path)) {
        const base64Data = JSON.parse(fs.readFileSync(base64Path, 'utf-8'));
        productImageBase64 = base64Data.base64;
      }
    } catch (e) {
      console.warn('[sd2] 读取 product_base64.json 失败:', e.message);
    }

    // 读取对标视频解析结果（如果有）
    const videoParsePath = path.join(projectDir, 'video_parse.json');
    let videoParse = null;
    try {
      if (fs.existsSync(videoParsePath)) {
        videoParse = JSON.parse(fs.readFileSync(videoParsePath, 'utf-8'));
      }
    } catch (e) {
      console.warn('[sd2] 读取 video_parse.json 失败:', e.message);
    }

    console.log(`[sd2] 分镜生成: projectId=${projectId}, duration=${durationSec}s`);

    const result = await sd2Service.generateStoryboard({
      projectId,
      strategyBrief,
      durationSec,
      videoParse,
    });

    res.json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// POST /api/sd2/grid-image - 生成九宫格图片（grid 模式）
// ============================================================

router.post('/grid-image', async (req, res, next) => {
  try {
    const { projectId, blockId } = req.body;

    if (!projectId) {
      return res.status(400).json({ error: '缺少 projectId' });
    }

    // TODO: 实现九宫格图片生成
    // 需要调用图片生成服务（如 Seedance/Flux）

    res.status(501).json({
      error: '九宫格图片生成功能尚未实现',
      hint: '请使用 text 模式生成分镜，或手动配置图片生成服务',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
