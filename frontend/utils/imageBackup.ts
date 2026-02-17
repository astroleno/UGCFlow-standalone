/**
 * 图片本地备份工具
 *
 * 流程：选择图片 → 先本地备份 → 上传 → 成功则删除备份，失败可重试
 * 使用 Cache API 存储 blob，避免 base64 占用 localStorage 过大
 */

const CACHE_NAME = 'ugcflow-image-backup';

/**
 * 将图片备份到本地 Cache
 * @param file - 原始图片文件
 * @param projectId - 项目 ID（作为备份 key）
 */
export async function saveImageBackup(file: File, projectId: string): Promise<void> {
  const cache = await caches.open(CACHE_NAME);
  await cache.put(`project-${projectId}`, new Response(file));
}

/**
 * 删除指定项目的本地图片备份
 * @param projectId - 项目 ID
 */
export async function deleteImageBackup(projectId: string): Promise<void> {
  const cache = await caches.open(CACHE_NAME);
  await cache.delete(`project-${projectId}`);
}

/**
 * 从本地备份恢复为 File（用于上传失败重试）
 * @param projectId - 项目 ID
 * @returns 恢复的 File 或 null
 */
export async function restoreImageFromBackup(projectId: string): Promise<File | null> {
  const cache = await caches.open(CACHE_NAME);
  const resp = await cache.match(`project-${projectId}`);
  if (!resp) return null;
  const blob = await resp.blob();
  return new File([blob], `product-${projectId}.png`, { type: blob.type });
}
