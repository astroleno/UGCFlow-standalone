/**
 * 视频生成 Worker
 * 
 * 功能：
 * - 封装视频生成逻辑（Yunwu/APIMart）
 * - 通过 progressCallback 报告进度
 * - 非阻塞执行（所有操作都是 I/O）
 * 
 * Worker 接口：
 * @param {object} params - 任务参数
 * @param {string} params.projectId - 项目ID
 * @param {string} params.imageBase64 - 图片 base64 数据
 * @param {string} params.prompt - 视频提示词
 * @param {string} [params.aspectRatio] - 画幅比例，默认 '9:16'
 * @param {string} [params.provider] - API 提供者: 'yunwu' | 'apimart' | 'auto'
 * @param {number} [params.duration] - 视频时长（秒），APIMart 专用
 * @param {string} [params.imageHost] - 图床选择: 'yunwu' | 'imagekit'
 * @param {function} progressCallback - 进度回调 (progress: 0-100, message?: string)
 * @returns {Promise<object>} { videoUrl, duration, provider }
 */

const config = require('../config');
const { uploadToImageKit, isImageKitConfigured } = require('../services/imageKitUpload');

const path = require('path');
const fs = require('fs');

/**
 * 延迟函数
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 上传图片到图床
 */
async function uploadImageToHost(imageBase64, provider, imageHost) {
  // 这里复用 videoGen 的逻辑，但为了简化，我们直接调用
  // 实际应该从 videoGen 导出这个函数
  const { uploadToImageKit } = require('../services/imageKitUpload');

  if (imageHost === 'imagekit' || (provider === 'apimart' && isImageKitConfigured())) {
    return await uploadToImageKit(imageBase64);
  }

  // 默认使用 Yunwu 图床
  const yunwuBase = config.YUNWU_BASE || 'https://yunwu.ai';
  const response = await fetch(`${yunwuBase}/v1/images/upload`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.YUNWU_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      image: imageBase64,
    }),
  });

  if (!response.ok) {
    throw new Error(`图片上传失败: ${response.status}`);
  }

  const data = await response.json();
  return data.url || data.image_url;
}

/**
 * 创建 Yunwu 视频任务
 */
async function createYunwuVideoTask(imageUrl, prompt, aspectRatio) {
  const yunwuBase = config.YUNWU_BASE || 'https://yunwu.ai';
  const response = await fetch(`${yunwuBase}/v1/videos`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.YUNWU_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      image_url: imageUrl,
      prompt: prompt,
      aspect_ratio: aspectRatio,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Yunwu 视频创建失败: ${response.status} - ${text}`);
  }

  return await response.json();
}

/**
 * 创建 APIMart 视频任务
 * @param {string} imageUrl - 图片 URL
 * @param {string} prompt - 视频提示词
 * @param {number} duration - 时长（秒）
 * @param {string} aspectRatio - 画幅比例
 * @param {string} [model] - 模型名（如 'veo3.1-fast', 'veo3.1-4k', 'veo3.1'），默认 'veo3.1-fast'
 */
async function createApimartVideoTask(imageUrl, prompt, duration, aspectRatio, model = 'veo3.1-fast') {
  const baseUrl = config.APIMART_BASE || 'https://api.apimart.ai';
  const url = `${baseUrl}/v1/videos/generations`;

  const requestBody = {
    model: model || 'veo3.1-fast',
    prompt: prompt,
    duration: duration,
    aspect_ratio: aspectRatio,
    image_urls: [imageUrl],
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.APIMART_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error(`APIMart 视频创建失败: ${response.status} - ${text}`);
  }

  const data = JSON.parse(text);
  let taskId = null;
  if (data?.data && Array.isArray(data.data) && data.data.length > 0) {
    taskId = data.data[0].task_id;
  }
  taskId = taskId || data?.task_id || data?.id;

  if (!taskId) {
    throw new Error(`APIMart 未返回任务 ID: ${text}`);
  }

  return taskId;
}

/**
 * 轮询 Yunwu 视频状态
 */
async function pollYunwuStatus(videoId, progressCallback) {
  const POLL_DELAY_FIRST = 30000;
  const POLL_INTERVAL = 5000;
  const MAX_POLLS = 120;

  progressCallback(10, '等待视频生成开始...');
  await delay(POLL_DELAY_FIRST);

  for (let i = 0; i < MAX_POLLS; i++) {
    const response = await fetch(`https://yunwu.ai/v1/videos/${videoId}`, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${config.YUNWU_KEY}`,
      },
    });

    if (!response.ok) {
      await delay(POLL_INTERVAL);
      continue;
    }

    const result = await response.json();
    const progress = result.progress || 0;
    progressCallback(10 + (progress / 100) * 85, `视频生成中... ${progress}%`);

    if (result.status === 'completed' && result.video_url) {
      progressCallback(100, '视频生成完成');
      return result.video_url;
    }

    if (result.status === 'failed' || result.status === 'error') {
      const errorMsg = result.detail?.message || result.error || '视频生成失败';
      throw new Error(errorMsg);
    }

    await delay(POLL_INTERVAL);
  }

  throw new Error('视频生成超时 (10分钟)');
}

/**
 * 轮询 APIMart 视频状态
 */
async function pollApimartStatus(apimartTaskId, progressCallback) {
  const baseUrl = config.APIMART_BASE || 'https://api.apimart.ai';
  const POLL_DELAY_FIRST = 10000;
  const POLL_INTERVAL = 10000;
  const MAX_POLLS = 60;

  progressCallback(10, '等待视频生成开始...');
  await delay(POLL_DELAY_FIRST);

  for (let i = 0; i < MAX_POLLS; i++) {
    const url = `${baseUrl}/v1/tasks/${encodeURIComponent(apimartTaskId)}?language=en`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${config.APIMART_KEY}`,
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      await delay(POLL_INTERVAL);
      continue;
    }

    const result = await response.json();
    const status = result?.data?.status || result?.status || 'unknown';
    const progress = result?.data?.progress ?? 0;
    progressCallback(10 + (progress / 100) * 85, `视频生成中... ${progress}%`);

    if (status === 'completed' || status === 'success') {
      const videoUrl = result?.data?.video_url || result?.video_url || result?.data?.result?.video_url;
      if (videoUrl) {
        progressCallback(100, '视频生成完成');
        return videoUrl;
      }
    }

    if (status === 'failed' || status === 'error') {
      const errorMsg = result?.data?.error || result?.error || '视频生成失败';
      throw new Error(errorMsg);
    }

    await delay(POLL_INTERVAL);
  }

  throw new Error('视频生成超时 (10分钟)');
}

/**
 * 确定可用的 provider
 */
function getAvailableProvider(preferProvider) {
  if (preferProvider === 'yunwu' && config.YUNWU_KEY) {
    return 'yunwu';
  }
  if (preferProvider === 'apimart' && config.APIMART_KEY) {
    return 'apimart';
  }
  if (preferProvider === 'auto') {
    if (config.YUNWU_KEY) return 'yunwu';
    if (config.APIMART_KEY) return 'apimart';
  }
  throw new Error('未配置视频生成 API（需要 YUNWU_KEY 或 APIMART_KEY）');
}

/**
 * 视频生成 Worker
 */
async function videoWorker(params, progressCallback) {
  const {
    projectId,
    imageBase64,
    prompt,
    aspectRatio = '9:16',
    provider: preferProvider = 'auto',
    duration = 8,
    imageHost = null,
    model = null, // 模型名（如 'veo3.1-fast', 'veo3.1-4k', 'veo3.1'），仅 APIMart 支持
    position = null, // 位置索引（0-8），用于保存文件
  } = params;

  if (!projectId || !imageBase64 || !prompt) {
    throw new Error('缺少必需参数: projectId, imageBase64, prompt');
  }

  try {
    // 1. 确定 provider
    const provider = getAvailableProvider(preferProvider);
    progressCallback(5, `使用 ${provider} 生成视频...`);

    // 2. 上传图片到图床
    progressCallback(10, '上传图片到图床...');
    const imageUrl = await uploadImageToHost(imageBase64, provider, imageHost);

    // 3. 创建视频任务
    progressCallback(15, '创建视频任务...');
    let externalId;
    let finalProvider = provider;

    if (provider === 'apimart') {
      // APIMart 需要等待图片生效
      progressCallback(20, '验证图片可访问性...');
      for (let retry = 0; retry < 5; retry++) {
        try {
          const checkRes = await fetch(imageUrl, { method: 'HEAD' });
          if (checkRes.status === 200) {
            break;
          }
        } catch (e) {
          // 忽略错误，继续重试
        }
        if (retry < 4) {
          await delay(2000);
        }
      }

      externalId = await createApimartVideoTask(imageUrl, prompt, duration, aspectRatio, model);
    } else {
      const result = await createYunwuVideoTask(imageUrl, prompt, aspectRatio);
      externalId = result.id;
    }

    // 4. 轮询直到完成
    let videoUrl;
    if (provider === 'apimart') {
      videoUrl = await pollApimartStatus(externalId, progressCallback);
    } else {
      videoUrl = await pollYunwuStatus(externalId, progressCallback);
    }

    // 5. 下载并保存视频文件到本地（如果指定了 position）
    let localVideoPath = null;
    if (position !== null && position !== undefined && videoUrl) {
      try {
        progressCallback(95, '下载视频文件...');
        const projectDir = path.join(config.PUBLIC_DIR, projectId);
        const videosDir = path.join(projectDir, 'videos');
        fs.mkdirSync(videosDir, { recursive: true });

        // 下载视频
        const videoResponse = await fetch(videoUrl);
        if (!videoResponse.ok) {
          throw new Error(`下载视频失败: ${videoResponse.status}`);
        }

        const videoBuffer = await videoResponse.arrayBuffer();
        const videoFileName = `shot_${String(position + 1).padStart(2, '0')}.mp4`;
        localVideoPath = path.join(videosDir, videoFileName);
        fs.writeFileSync(localVideoPath, Buffer.from(videoBuffer));

        console.log(`[videoWorker] 视频已保存: ${localVideoPath}`);
        progressCallback(100, '视频已保存');
      } catch (saveError) {
        console.error(`[videoWorker] 保存视频文件失败: ${saveError.message}`);
        // 不抛出错误，继续返回 videoUrl
      }
    }

    // 6. 返回结果
    return {
      videoUrl,
      localPath: localVideoPath, // 本地文件路径（如果已保存）
      duration,
      provider: finalProvider,
    };
  } catch (error) {
    progressCallback(0, `错误: ${error.message}`);
    throw error;
  }
}

module.exports = videoWorker;
