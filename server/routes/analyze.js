const express = require('express');
const path = require('path');
const fs = require('fs');
const { analyzeProduct } = require('../services/geminiService');
const config = require('../config');

const router = express.Router();

/**
 * POST /api/analyze
 * VLM 商品分析
 */
router.post('/', async (req, res, next) => {
  try {
    const { projectId, productInfo } = req.body;
    
    if (!projectId) {
      return res.status(400).json({ error: '缺少 projectId' });
    }
    
    // 读取产品图片 base64
    const projectDir = path.join(config.PUBLIC_DIR, projectId);
    const base64File = path.join(projectDir, 'product_base64.json');
    
    if (!fs.existsSync(base64File)) {
      return res.status(404).json({ error: '项目图片不存在' });
    }
    
    const { base64 } = JSON.parse(fs.readFileSync(base64File, 'utf-8'));

    const hasInfo = productInfo && String(productInfo).trim();
    if (hasInfo) {
      console.log(`[analyze] 项目 ${projectId}，产品介绍: ${String(productInfo).length}字`);
    } else {
      console.log(`[analyze] 项目 ${projectId}，仅图片解析`);
    }

    const analysis = await analyzeProduct(base64, productInfo || '');
    
    // 保存分析结果（双写：analysis.json 经典模式，product_analysis.json 裂变 Pipeline 复用）
    const analysisStr = JSON.stringify(analysis, null, 2);
    fs.writeFileSync(path.join(projectDir, 'analysis.json'), analysisStr);
    fs.writeFileSync(path.join(projectDir, 'product_analysis.json'), analysisStr);
    
    res.json({ analysis });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
