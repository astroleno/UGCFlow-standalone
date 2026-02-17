/**
 * 升级验证测试脚本
 * 测试 Phase 0 和 Phase 0.5 的核心功能
 */

const path = require('path');
const assert = require('assert');

// 设置测试环境
process.env.NODE_ENV = 'test';

async function runTests() {
  console.log('\n========================================');
  console.log('UGCFlow 升级验证测试');
  console.log('========================================\n');

  let passed = 0;
  let failed = 0;

  // 测试 1: 知识库加载
  console.log('📦 测试 1: 知识库加载...');
  try {
    const { loadKnowledge, loadKnowledgeSection } = require('./promptLoader');

    // 加载 ugc-hooks
    const hooks = await loadKnowledge('ugc-hooks');
    assert(hooks.length > 0, 'ugc-hooks 应有内容');
    assert(hooks.includes('Hook'), '应包含 Hook 关键词');
    console.log('   ✅ loadKnowledge("ugc-hooks") 成功');

    // 加载 section
    const patternInterrupt = await loadKnowledgeSection('ugc-hooks', 'hook_types');
    console.log(`   ✅ loadKnowledgeSection 成功 (${patternInterrupt.length} 字符)`);

    passed++;
  } catch (err) {
    console.log(`   ❌ 失败: ${err.message}`);
    failed++;
  }

  // 测试 2: 平台策略服务
  console.log('\n📦 测试 2: 平台策略服务...');
  try {
    const platformStrategy = require('./services/platformStrategyService');

    // TikTok 配置
    const tiktokConfig = platformStrategy.getPlatformConfig('tiktok');
    assert(tiktokConfig.pace === 'fast', 'TikTok 节奏应为 fast');
    assert(tiktokConfig.hook_window === '1-2s', 'TikTok hook_window 应为 1-2s');
    console.log('   ✅ getPlatformConfig("tiktok") 成功');

    // Get recommended hooks
    const tiktokHooks = platformStrategy.getRecommendedHooks('tiktok');
    assert(Array.isArray(tiktokHooks), '应返回数组');
    assert(tiktokHooks.includes('pattern_interrupt'), '应推荐 pattern_interrupt');
    console.log(`   ✅ getRecommendedHooks 成功: ${tiktokHooks.join(', ')}`);

    // Get recommended CTA
    const tiktokCTA = platformStrategy.getRecommendedCTA('tiktok');
    assert(tiktokCTA.primary === 'soft', 'TikTok CTA 应为 soft');
    console.log(`   ✅ getRecommendedCTA 成功: ${tiktokCTA.example}`);

    passed++;
  } catch (err) {
    console.log(`   ❌ 失败: ${err.message}`);
    failed++;
  }

  // 测试 3: 提示词模板加载（新流程使用 2_StrategyBrief）
  console.log('\n📦 测试 3: 提示词模板加载...');
  try {
    const { getPromptTemplate } = require('./promptLoader');

    const template = await getPromptTemplate('sd2/2_StrategyBrief');
    assert(template.system.length > 0, '系统提示词应有内容');
    assert(template.system.includes('Hook'), '应包含 Hook 指导');
    assert(template.system.includes('CTA'), '应包含 CTA 指导');
    console.log(`   ✅ 模板加载成功 (system: ${template.system.length} 字符)`);
    console.log(`   ✅ 包含 Hook/CTA 专业指导`);

    passed++;
  } catch (err) {
    console.log(`   ❌ 失败: ${err.message}`);
    failed++;
  }

  // 测试 4: Schema 增强
  console.log('\n📦 测试 4: Schema 增强...');
  try {
    const { getPromptTemplate } = require('./promptLoader');

    const template = await getPromptTemplate('sd2/2_StrategyBrief');

    // 检查 Schema 中是否有增强字段
    assert(template.schema.includes('hook_design'), 'Schema 应包含 hook_design');
    assert(template.schema.includes('cta_design'), 'Schema 应包含 cta_design');
    assert(template.schema.includes('emotional_arc'), 'Schema 应包含 emotional_arc');
    assert(template.schema.includes('authenticity_level'), 'Schema 应包含 authenticity_level');

    console.log('   ✅ Schema 包含 hook_design');
    console.log('   ✅ Schema 包含 cta_design');
    console.log('   ✅ Schema 包含 emotional_arc');
    console.log('   ✅ Schema 包含 authenticity_level');

    passed++;
  } catch (err) {
    console.log(`   ❌ 失败: ${err.message}`);
    failed++;
  }




  // 测试 5: 平台知识库文件
  console.log('\n📦 测试 5: 平台知识库文件...');
  try {
    const platformStrategy = require('./services/platformStrategyService');

    const tiktokKnowledge = await platformStrategy.loadPlatformKnowledge('tiktok');
    assert(tiktokKnowledge.length > 0, 'TikTok 知识库应有内容');
    console.log(`   ✅ TikTok 知识库加载成功 (${tiktokKnowledge.length} 字符)`);

    const promptSection = await platformStrategy.buildPlatformPromptSection('tiktok');
    assert(promptSection.includes('TikTok'), '应包含平台名称');
    assert(promptSection.includes('fast'), '应包含节奏信息');
    console.log('   ✅ buildPlatformPromptSection 成功');

    passed++;
  } catch (err) {
    console.log(`   ❌ 失败: ${err.message}`);
    failed++;
  }

  // 汇总
  console.log('\n========================================');
  console.log(`测试结果: ${passed} 通过, ${failed} 失败`);
  console.log('========================================\n');

  return failed === 0;
}

// 运行测试
runTests()
  .then(success => {
    process.exit(success ? 0 : 1);
  })
  .catch(err => {
    console.error('测试异常:', err);
    process.exit(1);
  });
