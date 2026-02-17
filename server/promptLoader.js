/**
 * 提示词模板加载器（Prompt Template Loader）
 * 
 * 负责读取、解析和缓存 prompt/*.md 模板文件。
 * 
 * 模板格式约定（统一分隔符）：
 * ┌─────────────────────────────────────┐
 * │ # 标题                              │  ← 文档说明区（不会被解析为提示词）
 * │ > 元数据...                          │
 * │                                     │
 * │ ---SYSTEM---                        │  ← 系统提示词开始
 * │ （系统提示词：定义 AI 角色和行为约束）  │
 * │                                     │
 * │ ---USER---                          │  ← 用户提示词开始
 * │ （用户提示词模板：包含 {{变量}} 占位符）│
 * │                                     │
 * │ ---SCHEMA---                        │  ← JSON Schema 开始
 * │ （JSON 输出格式示例/约束）             │
 * └─────────────────────────────────────┘
 * 
 * 分隔符之前的内容为文档说明，不会被解析为提示词。
 */

const fs = require('fs');
const fsPromises = require('fs').promises;
const path = require('path');
const config = require('./config');
const { injectKnowledge } = require('./services/knowledgeLoader');

/**
 * 提示词模板缓存结构：Map<name, { content: ParsedTemplate, mtime: number }>
 * 支持基于文件修改时间（mtime）的自动失效，
 * 修改提示词文件后无需重启服务即可生效。
 */
const cache = new Map();

/**
 * 知识库缓存结构：Map<knowledgeName, { content: string, sections: Map<sectionName, string>, mtime: number }>
 * 支持基于文件修改时间的自动失效，支持按 section 快速检索。
 */
const knowledgeCache = new Map();

// ============================================================
// 解析函数
// ============================================================

/**
 * 解析提示词模板内容
 * 
 * 使用 ---SYSTEM--- / ---USER--- / ---SCHEMA--- 分隔符提取各部分。
 * 分隔符之前的内容（标题、元数据等）会被自动忽略。
 * 
 * @param {string} content - 模板文件的完整内容
 * @returns {{ system: string, user: string, schema: string }}
 */
function parseTemplate(content) {
  // 提取 ---SYSTEM--- 到下一个分隔符之间的内容
  const systemMatch = content.match(
    /---SYSTEM---\s*([\s\S]*?)(?=---USER---|---SCHEMA---|$)/
  );

  // 提取 ---USER--- 到下一个分隔符之间的内容
  const userMatch = content.match(
    /---USER---\s*([\s\S]*?)(?=---SCHEMA---|$)/
  );

  // 提取 ---SCHEMA--- 之后的全部内容
  const schemaMatch = content.match(
    /---SCHEMA---\s*([\s\S]*)$/
  );

  // 提取 schema 部分，去除可能的 markdown code fence（```json ... ```）
  let schema = schemaMatch ? schemaMatch[1].trim() : '';
  const codeBlockMatch = schema.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    schema = codeBlockMatch[1].trim();
  }

  return {
    system: systemMatch ? systemMatch[1].trim() : '',
    user: userMatch ? userMatch[1].trim() : '',
    schema,
  };
}

// ============================================================
// 变量替换
// ============================================================

/**
 * 模板变量替换
 * 
 * 将模板中的 {{key}} 替换为 vars 对象中对应的值。
 * - 对象类型自动序列化为 JSON 字符串
 * - 未提供的变量保留原始 {{key}} 占位符
 * 
 * @param {string} template - 包含 {{变量}} 占位符的模板字符串
 * @param {Object} vars - 变量键值对，如 { product_name: '面霜' }
 * @returns {string} 替换后的字符串
 */
function fillTemplate(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const value = vars[key];
    // 未提供的变量保留占位符，方便调试定位
    if (value === undefined || value === null) {
      return `{{${key}}}`;
    }
    // 对象类型自动序列化为格式化 JSON
    return typeof value === 'object'
      ? JSON.stringify(value, null, 2)
      : String(value);
  });
}

// ============================================================
// 模板加载（带智能缓存）
// ============================================================

/**
 * 获取解析后的提示词模板（带 mtime 缓存自动失效）
 *
 * 首次加载后缓存到内存，后续调用会检查文件修改时间：
 * - 文件未修改 → 直接返回缓存（零 IO 开销）
 * - 文件已修改 → 重新读取并更新缓存（热更新）
 *
 * @param {string} name - 提示词文件名（不含扩展名），如 '1_ProductAnalysis'
 * @returns {Promise<{ system: string, user: string, schema: string }>}
 */
async function getPromptTemplate(name) {
  const filePath = path.join(config.PROMPT_DIR, `${name}.md`);

  try {
    // 获取文件修改时间
    const stat = await fsPromises.stat(filePath);
    const mtime = stat.mtimeMs;

    // 缓存命中且文件未修改 → 直接返回
    if (cache.has(name) && cache.get(name).mtime === mtime) {
      return cache.get(name).content;
    }

    // 读取文件并解析
    const content = await fsPromises.readFile(filePath, 'utf-8');
    let parsed = parseTemplate(content);

    // 知识库注入：检测并注入 {{KNOWLEDGE:xxx}} 占位符
    if (parsed.system.includes('{{KNOWLEDGE:') || parsed.user.includes('{{KNOWLEDGE:')) {
      parsed = {
        system: await injectKnowledge(parsed.system),
        user: await injectKnowledge(parsed.user),
        schema: parsed.schema,
      };
    }

    // 更新缓存
    cache.set(name, { content: parsed, mtime });

    console.log(`[promptLoader] 已加载模板: ${name}.md (system: ${parsed.system.length}字, user: ${parsed.user.length}字, schema: ${parsed.schema.length}字)`);

    return parsed;
  } catch (err) {
    throw new Error(`无法加载提示词模板: ${filePath} - ${err.message}`);
  }
}

/**
 * 获取解析后的提示词模板并注入变量
 * 
 * 等价于 getPromptTemplate() + fillTemplate()，一步完成。
 * 注意：schema 部分通常不需要变量替换，因此不做处理。
 * 
 * @param {string} name - 提示词文件名（不含扩展名）
 * @param {Object} vars - 变量键值对
 * @returns {Promise<{ system: string, user: string, schema: string }>}
 */
async function getFilledTemplate(name, vars = {}) {
  const template = await getPromptTemplate(name);
  return {
    system: fillTemplate(template.system, vars),
    user: fillTemplate(template.user, vars),
    schema: template.schema, // schema 不做变量替换
  };
}

// ============================================================
// 知识库加载（带智能缓存）
// ============================================================

/**
 * 解析 Markdown 内容中的 section
 *
 * Section 格式：以 ## SectionName 或 ### SectionName 开头，到下一个同级或更高级标题结束
 * 例如：
 *   ## curiosity_gap
 *   这里是内容...
 *
 *   ## another_section
 *
 * @param {string} content - Markdown 文件内容
 * @returns {Map<string, string>} sectionName -> content 的映射
 */
function parseKnowledgeSections(content) {
  const sections = new Map();

  // 匹配 ## 或 ### 开头的 section
  // 格式：## sectionName 或 ### sectionName
  const sectionRegex = /^(#{2,3})\s+(.+)$/gm;
  let match;
  const sectionPositions = [];

  // 收集所有 section 的位置
  while ((match = sectionRegex.exec(content)) !== null) {
    sectionPositions.push({
      level: match[1].length, // 2 表示 ##, 3 表示 ###
      name: match[2].trim(),
      startIndex: match.index,
      contentStart: match.index + match[0].length
    });
  }

  // 提取每个 section 的内容
  for (let i = 0; i < sectionPositions.length; i++) {
    const current = sectionPositions[i];
    const next = sectionPositions[i + 1];

    const sectionContent = next
      ? content.slice(current.contentStart, next.startIndex).trim()
      : content.slice(current.contentStart).trim();

    sections.set(current.name, sectionContent);
  }

  return sections;
}

/**
 * 加载知识库 Markdown 文件（带 mtime 缓存自动失效）
 *
 * 首次加载后缓存到内存，后续调用会检查文件修改时间：
 * - 文件未修改 → 直接返回缓存（零 IO 开销）
 * - 文件已修改 → 重新读取并更新缓存（热更新）
 *
 * @param {string} knowledgeName - 知识库文件名（不含扩展名），如 'ugc-hooks'
 * @returns {Promise<string>} 知识库文件的完整内容
 * @throws {Error} 当文件不存在或读取失败时抛出
 */
async function loadKnowledge(knowledgeName) {
  const filePath = path.join(config.KNOWLEDGE_DIR, `${knowledgeName}.md`);

  try {
    // 获取文件修改时间
    const stat = await fsPromises.stat(filePath);
    const mtime = stat.mtimeMs;

    // 缓存命中且文件未修改 → 直接返回
    if (knowledgeCache.has(knowledgeName) && knowledgeCache.get(knowledgeName).mtime === mtime) {
      return knowledgeCache.get(knowledgeName).content;
    }

    // 读取文件内容
    const content = await fsPromises.readFile(filePath, 'utf-8');

    // 解析 section（用于后续的按 section 检索）
    const sections = parseKnowledgeSections(content);

    // 更新缓存
    knowledgeCache.set(knowledgeName, { content, sections, mtime });

    console.log(`[promptLoader] 已加载知识库: ${knowledgeName}.md (${content.length} 字符, ${sections.size} 个 section)`);

    return content;
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error(`知识库文件不存在: ${filePath}`);
    }
    throw new Error(`无法加载知识库: ${filePath} - ${err.message}`);
  }
}

/**
 * 加载知识库的指定 section
 *
 * 先尝试从缓存获取，如未缓存则自动调用 loadKnowledge 加载。
 * Section 格式为 Markdown 中的 ## sectionName 或 ### sectionName。
 *
 * @param {string} knowledgeName - 知识库文件名（不含扩展名）
 * @param {string} sectionName - Section 名称，如 'curiosity_gap'
 * @returns {Promise<string>} Section 内容，如果 section 不存在则返回空字符串
 * @throws {Error} 当知识库文件不存在时抛出
 *
 * @example
 * const hookContent = await loadKnowledgeSection('ugc-hooks', 'curiosity_gap');
 */
async function loadKnowledgeSection(knowledgeName, sectionName) {
  // 检查缓存中是否已有该知识库
  if (!knowledgeCache.has(knowledgeName)) {
    // 自动加载并缓存
    await loadKnowledge(knowledgeName);
  }

  const cached = knowledgeCache.get(knowledgeName);

  // 检查文件是否被修改（热更新）
  try {
    const filePath = path.join(config.KNOWLEDGE_DIR, `${knowledgeName}.md`);
    const stat = await fsPromises.stat(filePath);
    if (cached.mtime !== stat.mtimeMs) {
      // 文件已修改，重新加载
      await loadKnowledge(knowledgeName);
    }
  } catch (err) {
    // 如果检查失败，继续使用缓存
    console.warn(`[promptLoader] 检查知识库修改时间失败: ${knowledgeName}.md`);
  }

  // 获取指定 section
  const sectionContent = cached.sections.get(sectionName);

  if (sectionContent === undefined) {
    console.warn(`[promptLoader] Section 不存在: ${knowledgeName}.md#${sectionName}`);
    return '';
  }

  return sectionContent;
}

// ============================================================
// 缓存管理
// ============================================================

/**
 * 清除指定或全部知识库缓存
 *
 * 通常不需要手动调用（mtime 检查已实现自动失效），
 * 但在测试或批量更新时可能有用。
 *
 * @param {string} [knowledgeName] - 知识库名称，不传则清除所有知识库缓存
 */
function clearKnowledgeCache(knowledgeName) {
  if (knowledgeName) {
    knowledgeCache.delete(knowledgeName);
  } else {
    knowledgeCache.clear();
  }
}

/**
 * 清除指定模板或全部缓存
 *
 * 通常不需要手动调用（mtime 检查已实现自动失效），
 * 但在测试或批量更新时可能有用。
 *
 * @param {string} [name] - 模板名称，不传则清除所有缓存
 */
function clearCache(name) {
  if (name) {
    cache.delete(name);
  } else {
    cache.clear();
  }
}

module.exports = {
  getPromptTemplate,
  getFilledTemplate,
  fillTemplate,
  parseTemplate,
  clearCache,
  // 知识库加载方法
  loadKnowledge,
  loadKnowledgeSection,
  clearKnowledgeCache,
};
