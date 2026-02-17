/**
 * 视频处理服务 (videoProcessor.js)
 *
 * 核心功能：
 * - compressVideo: 使用 ffmpeg 压缩视频到目标大小（默认 <10MB）
 * - getVideoInfo: 获取视频元信息（时长、分辨率、帧率等）
 * - preprocessUploadedVideo: 预处理上传的视频文件
 *
 * 依赖：ffmpeg 命令行工具（需预先安装）
 *
 * 目标大小说明：
 * - 10MB 视频经过 base64 编码后约为 13.3MB
 * - 这是 Gemini VLM API 视频上传的上限
 * - base64 编码会使数据量增加约 33%
 */

const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const os = require('os');
const config = require('../config');

// 默认配置
// 目标 10MB，base64 后约 13.3MB
const DEFAULT_TARGET_SIZE_MB = 10;
const DEFAULT_MAX_DURATION_SEC = 60;
const TARGET_SIZE_BYTES = DEFAULT_TARGET_SIZE_MB * 1024 * 1024;

/**
 * 检查 ffmpeg/ffprobe 是否可用
 * @returns {Promise<{available: boolean, error?: string}>}
 */
async function checkFFmpegAvailable() {
  return new Promise((resolve) => {
    const ffprobe = spawn('ffprobe', ['-version']);
    ffprobe.on('close', (code) => {
      if (code === 0) {
        resolve({ available: true });
      } else {
        resolve({
          available: false,
          error: 'ffprobe 返回非零退出码',
        });
      }
    });
    ffprobe.on('error', (err) => {
      resolve({
        available: false,
        error: err.message,
      });
    });
  });
}

/**
 * 获取视频信息（使用 ffprobe）
 * @param {string} videoPath - 视频文件路径
 * @returns {Promise<{duration: number, width: number, height: number, size: number, bitrate: number, fps: number}>}
 */
async function getVideoInfo(videoPath) {
  // 先检查文件是否存在
  try {
    await fs.access(videoPath);
  } catch {
    throw new Error(`视频文件不存在: ${videoPath}`);
  }

  return new Promise((resolve, reject) => {
    const ffprobe = spawn('ffprobe', [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      videoPath,
    ]);

    let stdout = '';
    let stderr = '';

    ffprobe.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    ffprobe.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    ffprobe.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`ffprobe failed with code ${code}: ${stderr}`));
        return;
      }

      try {
        const info = JSON.parse(stdout);
        const videoStream = info.streams?.find(s => s.codec_type === 'video');
        const format = info.format;

        if (!videoStream || !format) {
          reject(new Error('No video stream found in file'));
          return;
        }

        // 解析帧率（可能是 "30/1" 或 "29.97" 格式）
        let fps = 30;
        if (videoStream.r_frame_rate) {
          const parts = videoStream.r_frame_rate.split('/');
          if (parts.length === 2) {
            fps = parseFloat(parts[0]) / parseFloat(parts[1]);
          } else {
            fps = parseFloat(videoStream.r_frame_rate);
          }
        }

        resolve({
          duration: parseFloat(format.duration) || 0,
          width: videoStream.width || 0,
          height: videoStream.height || 0,
          size: parseInt(format.size) || 0,
          bitrate: parseInt(format.bit_rate) || 0,
          fps: Math.round(fps * 100) / 100,
        });
      } catch (err) {
        reject(new Error(`Failed to parse ffprobe output: ${err.message}`));
      }
    });

    ffprobe.on('error', (err) => {
      // 如果 ffprobe 命令不存在，提示安装
      if (err.code === 'ENOENT') {
        reject(new Error(
          'ffmpeg/ffprobe 未安装。请安装 ffmpeg：\n' +
          '  macOS: brew install ffmpeg\n' +
          '  Ubuntu: sudo apt install ffmpeg\n' +
          '  Windows: 从 https://ffmpeg.org/download.html 下载'
        ));
      } else {
        reject(new Error(`ffprobe spawn error: ${err.message}`));
      }
    });
  });
}

/**
 * 压缩视频到目标大小
 *
 * @param {string} inputPath - 输入视频路径
 * @param {string} outputPath - 输出视频路径
 * @param {Object} options - 压缩选项
 * @param {number} [options.targetSizeMB=10] - 目标大小（MB）
 * @param {number} [options.maxDuration=60] - 最大时长（秒），超过则截取前 N 秒
 * @param {number} [options.maxHeight=720] - 最大高度（像素）
 * @param {number} [options.targetFps=24] - 目标帧率
 * @returns {Promise<{compressed: boolean, trimmed: boolean, originalDuration: number, duration: number, sizeMB: number, outputPath: string}>}
 */
async function compressVideo(inputPath, outputPath, options = {}) {
  const targetSizeMB = options.targetSizeMB || DEFAULT_TARGET_SIZE_MB;
  const maxDuration = options.maxDuration || DEFAULT_MAX_DURATION_SEC;
  const maxHeight = options.maxHeight || 720;
  const targetFps = options.targetFps || 24;

  // 检查 ffmpeg 是否可用
  const ffmpegCheck = await checkFFmpegAvailable();
  if (!ffmpegCheck.available) {
    throw new Error(
      'ffmpeg 未安装，无法压缩视频。\n' +
      '请安装 ffmpeg：\n' +
      '  macOS: brew install ffmpeg\n' +
      '  Ubuntu: sudo apt install ffmpeg\n' +
      '  Windows: 从 https://ffmpeg.org/download.html 下载'
    );
  }

  // 获取原视频信息
  const videoInfo = await getVideoInfo(inputPath);
  console.log(`[videoProcessor] 原视频: ${videoInfo.duration.toFixed(1)}s, ` +
    `${videoInfo.width}x${videoInfo.height}, ` +
    `${(videoInfo.size / 1024 / 1024).toFixed(2)}MB`);

  const originalDuration = videoInfo.duration;
  const needTrim = videoInfo.duration > maxDuration;
  const targetDuration = needTrim ? maxDuration : videoInfo.duration;

  // 检查是否需要压缩
  if (videoInfo.size <= TARGET_SIZE_BYTES && !needTrim && videoInfo.height <= maxHeight) {
    // 直接复制文件
    await fs.copyFile(inputPath, outputPath);
    console.log(`[videoProcessor] 视频无需压缩，直接复制`);
    return {
      compressed: false,
      trimmed: false,
      originalDuration,
      duration: originalDuration,
      sizeMB: videoInfo.size / 1024 / 1024,
      outputPath,
    };
  }

  // 计算目标比特率
  // 目标比特率 = (目标大小 * 8 * 1024 * 1024) / 时长 (bits per second)
  // 留 5% 安全余量
  const targetBitrate = Math.floor((targetSizeMB * 8 * 1024 * 1024 * 0.95) / targetDuration);

  return new Promise((resolve, reject) => {
    const args = [
      '-y', // 覆盖输出文件
      '-i', inputPath,
    ];

    // 如果需要截取
    if (needTrim) {
      args.push('-t', String(maxDuration));
    }

    // 视频编码设置
    args.push(
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '28', // 质量因子，越大压缩率越高
      '-maxrate', `${targetBitrate}`,
      '-bufsize', `${targetBitrate * 2}`,
      '-vf', `scale=-2:${maxHeight}`, // 限制高度，宽度自动计算
      '-r', String(targetFps),
      '-c:a', 'aac',
      '-b:a', '64k', // 音频比特率
      '-movflags', '+faststart', // 优化网络播放
      outputPath
    );

    console.log(`[videoProcessor] ffmpeg 压缩参数:`);
    console.log(`  目标大小: ${targetSizeMB}MB`);
    console.log(`  目标时长: ${targetDuration.toFixed(1)}s`);
    console.log(`  目标比特率: ${(targetBitrate / 1000).toFixed(0)}kbps`);
    console.log(`  最大高度: ${maxHeight}px`);

    const ffmpeg = spawn('ffmpeg', args);

    let stderr = '';
    ffmpeg.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    ffmpeg.on('close', async (code) => {
      if (code !== 0) {
        reject(new Error(`ffmpeg compression failed (code ${code}): ${stderr.slice(-500)}`));
        return;
      }

      try {
        const outputInfo = await getVideoInfo(outputPath);
        console.log(`[videoProcessor] 压缩完成: ${outputInfo.duration.toFixed(1)}s, ` +
          `${(outputInfo.size / 1024 / 1024).toFixed(2)}MB`);

        resolve({
          compressed: true,
          trimmed: needTrim,
          originalDuration,
          duration: outputInfo.duration,
          sizeMB: outputInfo.size / 1024 / 1024,
          outputPath,
        });
      } catch (err) {
        reject(new Error(`Failed to verify output: ${err.message}`));
      }
    });

    ffmpeg.on('error', (err) => {
      reject(new Error(`ffmpeg spawn error: ${err.message}`));
    });
  });
}

/**
 * 预处理上传的视频（压缩 + 截取）
 *
 * @param {Object} params
 * @param {string} params.projectId - 项目 ID
 * @param {string} params.inputPath - 上传的视频临时路径
 * @param {string} [params.outputName='reference_compressed.mp4'] - 输出文件名
 * @param {Object} [params.options] - 压缩选项
 * @returns {Promise<{compressed: boolean, trimmed: boolean, originalDuration: number, duration: number, sizeMB: number, videoUrl: string, videoPath: string}>}
 */
async function preprocessUploadedVideo({ projectId, inputPath, outputName = 'reference_compressed.mp4', options = {} }) {
  // 确保项目目录存在
  const projectDir = path.join(config.PUBLIC_DIR, projectId);
  await fs.mkdir(projectDir, { recursive: true });

  const outputPath = path.join(projectDir, outputName);

  // 执行压缩
  const result = await compressVideo(inputPath, outputPath, options);

  return {
    ...result,
    videoUrl: `/public/${projectId}/${outputName}`,
    videoPath: outputPath,
  };
}

/**
 * 读取视频为 base64
 * @param {string} videoPath - 视频文件路径
 * @returns {Promise<string>} base64 编码的视频内容
 */
async function readVideoAsBase64(videoPath) {
  const buffer = await fs.readFile(videoPath);
  return buffer.toString('base64');
}

module.exports = {
  checkFFmpegAvailable,
  getVideoInfo,
  compressVideo,
  preprocessUploadedVideo,
  readVideoAsBase64,
};
