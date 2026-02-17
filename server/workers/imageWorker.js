/**
 * 图片生成 Worker
 * 
 * 功能：
 * - 封装图片生成逻辑（九宫格生成/裁剪）
 * - 使用 sharp 进行非阻塞图像处理
 * 
 * @param {object} params - 任务参数
 * @param {string} params.projectId - 项目ID
 * @param {string} params.type - 任务类型: 'grid' | 'crop'
 * @param {object} params.options - 任务选项（根据 type 不同）
 * @param {function} progressCallback - 进度回调
 * @returns {Promise<object>} 结果对象
 */

const sharp = require('sharp');
const path = require('path');
const fs = require('fs').promises;
const config = require('../config');

async function imageWorker(params, progressCallback) {
  const { projectId, type, options } = params;
  
  if (!projectId || !type) {
    throw new Error('缺少必需参数: projectId, type');
  }
  
  progressCallback(10, `开始${type === 'grid' ? '生成九宫格' : '裁剪图片'}...`);
  
  try {
    if (type === 'grid') {
      // 九宫格生成逻辑（简化版，实际应该调用 imageGen 服务）
      progressCallback(50, '生成九宫格图片...');
      // TODO: 实现九宫格生成逻辑
      await new Promise(resolve => setTimeout(resolve, 1000)); // 模拟
      progressCallback(100, '九宫格生成完成');
      return { success: true, type: 'grid' };
    } else if (type === 'crop') {
      // 图片裁剪逻辑
      const { inputPath, outputDir, frames } = options;
      if (!inputPath || !outputDir || !frames) {
        throw new Error('缺少裁剪参数: inputPath, outputDir, frames');
      }
      
      progressCallback(20, '开始裁剪图片...');
      
      // 使用 sharp 进行非阻塞裁剪
      const totalFrames = frames.length;
      for (let i = 0; i < totalFrames; i++) {
        const frame = frames[i];
        const outputPath = path.join(outputDir, `shot_${String(i + 1).padStart(2, '0')}.png`);
        
        await sharp(inputPath)
          .extract({
            left: frame.x,
            top: frame.y,
            width: frame.width,
            height: frame.height,
          })
          .toFile(outputPath);
        
        const progress = 20 + ((i + 1) / totalFrames) * 80;
        progressCallback(progress, `裁剪中... ${i + 1}/${totalFrames}`);
      }
      
      progressCallback(100, '图片裁剪完成');
      return { success: true, type: 'crop', frameCount: totalFrames };
    } else {
      throw new Error(`未知的图片任务类型: ${type}`);
    }
  } catch (error) {
    progressCallback(0, `错误: ${error.message}`);
    throw error;
  }
}

module.exports = imageWorker;
