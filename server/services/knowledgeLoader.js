/**
 * 知识库加载服务
 *
 * 按需加载 prompt/sd2/knowledge/*.md 和 templates/*.md
 * 支持内存缓存，文件修改时自动失效
 */

const fs = require('fs').promises;
const path = require('path');
const config = require('../config');

/** 知识库根目录 - 统一使用 server/knowledge/ */
const KNOWLEDGE_DIR = config.KNOWLEDGE_DIR; // server/knowledge/
const TEMPLATES_DIR = path.join(config.ROOT_DIR, 'prompt', 'sd2', 'templates');

/** 缓存：{ filePath -> { content, mtime } } */
const cache = new Map();

/**
 * 加载单个知识库文件
 * @param {string} name - 文件名（不含 .md），如 'camera_motion'、'hooks'
 * @param {string} [subdir='knowledge'] - 子目录：'knowledge' | 'templates'
 * @returns {Promise<string>} 文件内容，失败返回空字符串
 */
async function loadKnowledge(name, subdir = 'knowledge') {
  const dir = subdir === 'templates' ? TEMPLATES_DIR : KNOWLEDGE_DIR;
  const filePath = path.join(dir, `${name}.md`);

  try {
    const stat = await fs.stat(filePath);
    const cached = cache.get(filePath);
    if (cached && cached.mtime === stat.mtimeMs) {
      return cached.content;
    }
    const content = await fs.readFile(filePath, 'utf-8');
    cache.set(filePath, { content, mtime: stat.mtimeMs });
    return content;
  } catch (err) {
    console.warn(`[knowledgeLoader] 加载失败 ${filePath}:`, err.message);
    return '';
  }
}

/**
 * 批量加载知识库
 * @param {string[]} names - 文件名数组
 * @param {string} [subdir='knowledge']
 * @returns {Promise<string>} 合并后的内容，用 \n\n 分隔
 */
async function loadKnowledgeSet(names, subdir = 'knowledge') {
  const contents = await Promise.all(names.map((n) => loadKnowledge(n, subdir)));
  return contents.filter(Boolean).join('\n\n');
}

/**
 * 按场景选择要加载的知识库
 * @param {string} scenario - 场景：'strategy' | 'storyboard' | 'audience' | 'scene' | 'tone' | 'hook' | 'platform'
 * @returns {Promise<string>} 相关知识库内容
 */
async function selectKnowledgeForScenario(scenario) {
  const mapping = {
    strategy: ['camera_motion', 'shot_size', 'visual_styles', 'hooks', 'platforms'],
    storyboard: ['camera_motion', 'shot_size', 'camera_angle', 'visual_styles', 'effects', 'emotions', 'rhythm'],
    audience: ['hooks', 'platforms'],
    scene: ['camera_motion', 'shot_size', 'visual_styles'],
    tone: ['emotions', 'rhythm', 'visual_styles'],
    hook: ['hooks'],
    platform: ['platforms'],
    metrics: ['metrics'],
  };
  const names = mapping[scenario] || ['camera_motion', 'hooks'];
  return loadKnowledgeSet(names);
}

/**
 * 知识库注入：将模板中的 {{KNOWLEDGE:name}} 占位符替换为知识库内容
 * 支持 {{KNOWLEDGE:name}} 和 {{KNOWLEDGE:templates/name}} 两种语法
 *
 * @param {string} template - 包含 {{KNOWLEDGE:name}} 占位符的模板字符串
 * @returns {Promise<string>} 注入知识库后的模板
 *
 * @example
 * const template = '参考：\n{{KNOWLEDGE:hooks}}\n{{KNOWLEDGE:templates/opening}}';
 * const result = await injectKnowledge(template);
 */
async function injectKnowledge(template) {
  const regex = /\{\{KNOWLEDGE:([a-zA-Z0-9_/]+)\}\}/g;
  const matches = [...template.matchAll(regex)];

  if (matches.length === 0) {
    return template;
  }

  // 收集所有需要加载的知识库名称
  const uniqueNames = [...new Set(matches.map((m) => m[1]))];

  // 并行加载所有知识库
  const knowledgeMap = new Map();
  await Promise.all(
    uniqueNames.map(async (name) => {
      // 支持模板目录：templates/name 格式
      const [subdir, filename] = name.includes('/')
        ? [name.split('/')[0], name.split('/').slice(1).join('/')]
        : ['knowledge', name];

      const content = await loadKnowledge(filename, subdir);
      knowledgeMap.set(name, content);
    })
  );

  // 替换所有占位符
  let result = template;
  for (const [name, content] of knowledgeMap) {
    result = result.replace(new RegExp(`\\{\\{KNOWLEDGE:${name.replace(/\//g, '/')}\\}\\}`, 'g'), content);
  }

  return result;
}

module.exports = {
  loadKnowledge,
  loadKnowledgeSet,
  selectKnowledgeForScenario,
  injectKnowledge,
  KNOWLEDGE_DIR,
  TEMPLATES_DIR,
};
