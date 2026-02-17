const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const config = require('../config');
const projectDAO = require('../db/projectDAO');

const router = express.Router();

// 配置 multer（内存存储，直接返回 base64）
const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|webp/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (extname && mimetype) {
      return cb(null, true);
    }
    cb(new Error('只支持图片格式：jpeg, jpg, png, webp'));
  },
});

/**
 * POST /api/upload
 * 上传产品图片
 */
router.post('/', upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '缺少图片文件' });
    }

    const existingProjectId = req.body.projectId || null;

    let projectId;
    if (existingProjectId && projectDAO.findById(existingProjectId)) {
      projectId = existingProjectId;
    } else {
      projectId = uuidv4();
    }

    const projectDirFinal = path.join(config.PUBLIC_DIR, projectId);
    fs.mkdirSync(projectDirFinal, { recursive: true });
    fs.mkdirSync(path.join(projectDirFinal, 'videos'), { recursive: true });

    const imageExt = path.extname(req.file.originalname) || '.png';
    const imagePath = path.join(projectDirFinal, `product${imageExt}`);
    fs.writeFileSync(imagePath, req.file.buffer);

    const base64 = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype;
    const imageBase64 = `data:${mimeType};base64,${base64}`;

    fs.writeFileSync(
      path.join(projectDirFinal, 'product_base64.json'),
      JSON.stringify({ base64: imageBase64, mimeType })
    );

    const productName = req.body.productName || '';
    const productInfo = req.body.productInfo || '';
    const targetAudience = req.body.targetAudience || '';
    const workflowMode = (req.body.workflowMode === 'seedance' || req.body.workflowMode === 'classic') ? req.body.workflowMode : 'seedance';
    const preferredLanguage = /[\u4e00-\u9fa5]/.test(targetAudience) ? 'zh-CN' : 'en-US';
    const productInfoCombined = [productName, productInfo].filter(Boolean).join('\n');
    fs.writeFileSync(
      path.join(projectDirFinal, 'user_input.json'),
      JSON.stringify({ productName, productInfo, targetAudience, preferredLanguage }, null, 2)
    );

    const projectName = req.body.name || `项目 ${projectId.slice(0, 8)}`;
    const project = projectDAO.findById(projectId);
    if (project) {
      projectDAO.update(projectId, {
        product_image_path: `/${projectId}/product${imageExt}`,
        product_info: productInfoCombined,
        target_audience: targetAudience,
        current_step: 1,
        workflow_mode: workflowMode,
      });
      console.log(`[upload] 项目 ${projectId} 已更新（添加图片）, 模式: ${workflowMode}, 产品介绍: ${productInfo.length}字`);
    } else {
      projectDAO.create({
        id: projectId,
        name: projectName,
        status: 'active',
        product_image_path: `/${projectId}/product${imageExt}`,
        product_info: productInfoCombined,
        target_audience: targetAudience,
        current_step: 1,
        workflow_mode: workflowMode,
      });
      console.log(`[upload] 项目 ${projectId} 创建完成（DB已同步）, 模式: ${workflowMode}, 产品介绍: ${productInfo.length}字`);
    }
    
    res.json({
      projectId,
      name: projectName,
      imageUrl: `/public/${projectId}/product${imageExt}`,
      imageBase64, // 返回 base64 供前端预览
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
