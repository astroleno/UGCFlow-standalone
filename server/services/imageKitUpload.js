/**
 * ImageKit 图片上传服务
 * 
 * 用于上传生成的图片到 ImageKit 图床，以便生成视频时使用
 */

const config = require('../config');
const { v4: uuidv4 } = require('uuid');

/**
 * 检查 ImageKit 是否已配置
 */
function isImageKitConfigured() {
    return !!(config.IMAGEKIT_PRIVATE_KEY && config.IMAGEKIT_URL_ENDPOINT);
}

/**
 * 上传 Base64 图片 to ImageKit
 * @param {string} base64Data - 图片 Base64 字符串 (可以带前缀 data:image/png;base64,... 也可以不带)
 * @param {string} fileName - 可选文件名
 * @returns {Promise<string>} 图片 URL
 */
async function uploadToImageKit(base64Data, fileName = null) {
    if (!isImageKitConfigured()) {
        throw new Error('ImageKit 未配置 (IMAGEKIT_PRIVATE_KEY, IMAGEKIT_URL_ENDPOINT)');
    }

    // 清理 base64 前缀
    const base64Clean = base64Data.replace(/^data:image\/\w+;base64,/, '');

    const formData = new FormData();
    formData.append('file', base64Clean);
    formData.append('fileName', fileName || `${uuidv4()}.png`);
    formData.append('useUniqueFileName', 'true');

    // ImageKit Upload API
    const authHeader = 'Basic ' + Buffer.from(config.IMAGEKIT_PRIVATE_KEY + ':').toString('base64');

    const response = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
        method: 'POST',
        headers: {
            'Authorization': authHeader
        },
        body: formData
    });

    if (!response.ok) {
        const text = await response.text();
        throw new Error(`ImageKit Upload Failed: ${response.status} - ${text}`);
    }

    const data = await response.json();
    return data.url;
}

module.exports = {
    isImageKitConfigured,
    uploadToImageKit
};
