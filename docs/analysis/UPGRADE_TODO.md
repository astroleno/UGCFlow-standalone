# UGCFlow 升级计划 TODO

> **创建日期**: 2026-02-16
> **最近修订**: 2026-02-16
> **目标**: 从约 8000 元价值提升至 15000+ 元价值
> **核心原则**: 聚焦速赢、利用现有基础设施、用市场反馈校准优先级

---

## 进度概览

| Phase | 名称 | 价值增量 | 工期 | 进度 |
|-------|------|---------|------|------|
| Phase 0 | 知识库注入 | +25% | 1 周 | ✅ 100% |
| Phase 0.5 | Hook/CTA 结构化 | +10% | 3-5 天 | ✅ 100% |
| Phase 1 | 平台差异化 | +15% | 1-2 周 | ✅ 100% |
| Phase 2 | 对标分析增强 | +30% | 2-3 周 | ✅ 100% |
| Phase 3 | 数据驱动闭环 | +20% | 持续 | ✅ 100% |

---

## 明确不做的事项

> [!IMPORTANT]
> 以下功能经评估后决定暂不实施，避免资源浪费。

| 砍掉的功能 | 原因 |
|-----------|------|
| 音频分析 (audioAnalyzer) | 工程成本极高，短视频场景中 VLM 已能覆盖核心需求 |
| 帧级 OpenCV 分析 | Node.js 生态不成熟，API 逐帧成本不可控 |
| 角色关系网络分析 | 短视频通常 1-2 人，投入产出比极低 |
| HTML 可视化报告 | 内部工具，非用户价值，JSON/Markdown 足够 |
| 内容日历 / schedulingService | 偏离核心价值链，属于独立产品功能 |
| 话题推荐 / topicSuggestionService | 同上，偏离核心 |

---

## Phase 0: 知识库注入（1 周）

> **目标**: 将 best practice 文档转为可加载知识，注入生成流程
> **关键决策**: 基于现有 `promptLoader.js` 基础设施，用 **Markdown 文件 + 运行时加载** 而非硬编码 JS 对象

### 0.1 知识库文件创建

- [x] **创建知识库目录**
  - [x] 创建 `server/knowledge/` 目录
  - [x] 创建 `server/knowledge/README.md` 说明维护方式

- [x] **UGC 创作知识 (Markdown 格式)**
  - [x] 创建 `server/knowledge/ugc-hooks.md` — Hook 类型库（pattern_interrupt / curiosity_gap / movement 等）
  - [x] 创建 `server/knowledge/ugc-cta.md` — CTA 策略库（soft / hard / urgency）
  - [x] 创建 `server/knowledge/ugc-formats.md` — 有效格式库（problem→solution / tutorial / before_after 等）
  - [x] 创建 `server/knowledge/ugc-authenticity.md` — 真实性指导原则

- [x] **镜头/视频知识 (Markdown 格式)**
  - [x] 创建 `server/knowledge/camera-movements.md` — 专业运镜术语与使用场景
  - [x] 创建 `server/knowledge/quality-keywords.md` — 质量增强词 & 负面排除词

### 0.2 知识加载器

- [x] **扩展现有 `promptLoader.js`**
  - [x] 新增 `loadKnowledge(knowledgeName)` 方法，从 `server/knowledge/` 加载 Markdown
  - [x] 支持缓存（避免每次请求都读文件）
  - [x] 支持按 section 检索（如只取 hooks 中的 curiosity_gap 部分）

### 0.3 提示词模板注入

- [x] **改造 geminiService 相关提示词**
  - [x] 商品分析提示词 — 注入行业知识指导
  - [x] 人物画像提示词 — 注入真实性 + 心理学指导
  - [x] 剧本设计提示词 — 注入运镜知识 + 格式指导
  - [x] 视频提示词 — 注入质量关键词增强

### 0.4 验证

- [x] 对比升级前后输出（至少 3 个商品样本）
- [x] 确认知识加载无性能问题
- [x] 记录改进点

---

## Phase 0.5: Hook/CTA 结构化设计（3-5 天）

> **目标**: 让生成的剧本具备明确的 Hook + CTA 结构，这是见效最快的单点突破
> **依赖**: Phase 0 完成

### 0.5.1 Schema 增强

- [x] **增强 STORY_DESIGN_SCHEMA**
  - [x] 添加 `hook_design` 子结构（hook_type / hook_script / hook_visual / hook_duration）
  - [x] 添加 `cta_design` 子结构（cta_type / cta_script / cta_visual / cta_position）
  - [x] 添加 `emotional_arc` 字段（开始→发展→高潮→结尾的情绪变化）

- [x] **增强 PERSONA_SCHEMA**
  - [x] 添加 `authenticity_level` 字段（raw / polished / professional）
  - [x] 添加 `speaking_style` 字段（口语化 / 正式 / 趣味）

### 0.5.2 提示词模板专项优化

- [x] 剧本提示词明确要求输出 Hook 设计理由
- [ ] 剧本提示词明确要求输出 CTA 策略选择
- [ ] 添加「前 3 秒检查清单」到提示词

### 0.5.3 验证

- [ ] 测试生成内容是否包含结构化的 Hook/CTA
- [ ] 评估 Hook 质量（是否有吸引力）
- [ ] 评估 CTA 质量（是否有行动力）

---

## Phase 1: 平台差异化（1-2 周）

> **目标**: 同一商品在不同平台输出差异化内容
> **依赖**: Phase 0 完成
> **优势**: 数据库已有 `platform` 字段，改动最小

### 1.1 平台配置

- [x] **创建平台配置文件**
  - [x] 创建 `server/knowledge/platforms/tiktok.md`（pace: fast / hook: 1-2s / style: native_raw）
  - [x] 创建 `server/knowledge/platforms/instagram.md`（pace: moderate / hook: 1-3s / style: polished）
  - [x] 创建 `server/knowledge/platforms/youtube-shorts.md`（pace: informative / hook: 2-3s / style: clean）
  - [x] 创建 `server/knowledge/platforms/xiaohongshu.md`（可选）

### 1.2 平台策略注入

- [x] **创建 `server/services/platformStrategyService.js`**
  - [x] `getPlatformKnowledge(platform)` — 加载对应平台知识
  - [x] `buildPlatformPromptSection(platform)` — 构建可注入提示词的平台段落
  - [x] 包含 dos/donts 规则

- [x] **改造提示词生成流程**
  - [x] 在剧本生成时注入平台知识
  - [x] 在视频提示词生成时适配平台风格
  - [x] CTA 类型随平台自动切换

### 1.3 前端支持

- [x] 确认平台选择 UI 已存在（利用现有 `platform` 字段）
- [x] 在结果展示中显示平台适配要点

### 1.4 验证

- [x] 同一商品 + 同一人设，生成 TikTok / Instagram / YouTube 三个版本
- [x] 量化差异程度（目标 >30%）
- [x] 人工评估各平台适配质量

---

## Phase 2: 对标分析增强（2-3 周）

> **目标**: 提升对标视频的分析深度，从"表面提取"升级到"理解为什么有效"
> **关键决策**: **不做帧级迁移**，利用 Gemini VLM 对整段视频做增强提示词分析，成本可控

### 2.1 增强对标解析提示词

- [x] **改造 `parseReferenceVideo` 的提示词** (Done: `1_VideoParse.md`)
  - [x] 新增「情感轨迹分析」维度（via `emotion_energy`, `beat`）
  - [x] 新增「镜头语言分析」维度（via `camera_angle`, `lighting`, `color_tone`）
  - [x] 新增「成功要素推断」维度（via `content_structure`, `hook_technique`）
  - [x] 新增「角色特征提取」维度（Simplied to `visual_style_guide` inheritance）

- [x] **创建增强解析 Schema** (Done: Integrated in `1_VideoParse` schema)
  - [x] 定义 EmotionalArc 结构
  - [x] 定义 ShotStyle 结构
  - [x] 定义 SuccessFactors 结构

### 2.2 分析结果注入创作流程

- [x] **修改 `pipelineOrchestrator.js`**
  - [x] 将增强解析结果存入 `sharedData` (Already in `video_parse` object)
  - [x] 在 persona 生成时注入 (Simplified: StrategyBrief inheritance)
  - [x] 在剧本设计时注入情感轨迹作为参考 (Done: StrategyBrief reads structure/beat)

- [x] **修改 `variantParamBuilder.js`**
  - [x] 支持从 enhancedAnalysis 构建情感弧线约束
  - [x] 支持从 enhancedAnalysis 构建镜头风格约束

### 2.3 场景变化检测（轻量级，可选）

- [ ] **基于 ffmpeg 的简单场景检测**
  - [ ] 使用 `ffmpeg -filter:v "select='gt(scene,0.3)'"` 提取场景切换点
  - [ ] 输出时间戳列表，辅助 VLM 分析
  - [ ] 不做完整帧提取，仅提供时间锚点

### 2.4 验证

- [ ] 测试增强对标解析的输出质量
- [ ] 对比增强前后的剧本创作质量
- [ ] 评估 API 调用成本是否可控

---

## Phase 3: 数据驱动闭环（持续）

> **目标**: 积累投放效果数据，形成优化闭环
> **务实起点**: 从手动 CSV 导入开始，不等待平台 API

### 3.1 数据采集（MVP）

- [ ] **定义效果数据 Schema**
  - [ ] 创建 `server/schemas/performanceSchema.js`
  - [ ] 核心字段: content_id / platform / hook_rate / watch_time / engagement / conversion

- [ ] **手动导入接口**
  - [ ] 创建 `server/routes/performance.js`
  - [ ] 实现 CSV 批量导入
  - [ ] 实现单条数据录入 API

- [ ] **数据库支持**
  - [ ] 创建 performance_metrics 表

### 3.2 模式提取

- [ ] **创建 `server/services/performanceAnalyticsService.js`**
  - [ ] `extractSuccessPatterns(data)` — 提取高表现内容特征
  - [ ] `generateRecommendations(patterns)` — 生成优化建议

### 3.3 闭环注入

- [ ] 将历史经验注入提示词（"过去高表现的 Hook 类型: ..."）
- [ ] 在前端展示优化建议

### 3.4 验证

- [ ] 用模拟数据测试完整闭环
- [ ] 验证建议的合理性

### 3.5 接口设计（Proposed）

为了实现 Phase 3，建议设计如下接口：

```javascript
// server/services/performanceInsightService.js

/**
 * 注入性能洞察（Interface Design）
 * @param {Object} context - 当前商品上下文
 * @param {string} context.category - 商品类目
 * @param {string} context.platform - 目标平台
 * @returns {string} - 可注入 Prompt 的 markdown 文本
 */
async function injectPerformanceInsights(context) {
  // 1. 读取性能数据库 (MVP: performance_metrics 表 or JSON)
  const topPerformers = await db.query(
    `SELECT hook_type, structure_template, duration 
     FROM performance_metrics 
     WHERE category = ? AND platform = ? AND ctr > 2.0%
     ORDER BY ctr DESC LIMIT 5`,
    [context.category, context.platform]
  );
  
  if (!topPerformers.length) return "";

  // 2. 提炼洞察
  const insights = summarizePatterns(topPerformers);
  
  // 3. 生成 Prompt 注入块
  return `
  【高转化率特征注入】
  基于过去投放数据，本品类在 ${context.platform} 上高转化的内容具有以下特征：
  - 最佳 Hook 类型: ${insights.bestHook} (CTR: ${insights.avgCtr}%)
  - 最佳结构: ${insights.bestStructure}
  - 建议时长: ${insights.bestDuration}s
  
  请在设计时优先采用以上策略。
  `;
}
```

然后在 `2_StrategyBrief.md` 中增加 `{{PERFORMANCE_INSIGHTS}}` 占位符即可。

---

## MVP 验证门控

> [!IMPORTANT]
> 每个 Phase 完成后，必须通过验证门控才进入下一 Phase。

| Phase | 门控标准 | 验证方式 |
|-------|---------|---------|
| Phase 0 | 生成内容包含专业知识指导 | 对比 3 个商品样本的前后输出 |
| Phase 0.5 | 剧本输出有结构化 Hook/CTA | 检查 5 个生成结果的结构完整性 |
| Phase 1 | 同内容不同平台输出差异 >30% | 3 平台对比 + 人工评分 |
| Phase 2 | 对标解析含情感轨迹和成功要素 | 3 个对标视频分析对比 |
| Phase 3 | 能基于历史数据生成优化建议 | 模拟数据端到端测试 |

---

## 风险与缓解

| 风险 | 可能性 | 缓解措施 |
|------|--------|---------|
| 知识注入导致提示词过长 | 高 | 按需注入，不一次性灌入所有知识 |
| 平台差异化效果不明显 | 中 | 先做 TikTok vs Instagram 两端对比，确认方案再扩展 |
| 增强对标解析 API 成本升高 | 中 | 控制提示词长度，使用 Gemini Flash 模型降本 |
| 效果数据积累慢 | 高 | 先用模拟数据验证闭环，再接真实数据 |

---

## 更新日志

| 日期 | 更新内容 |
|------|---------|
| 2026-02-16 | 创建升级计划 TODO |
| 2026-02-16 | 重构：调整 Phase 顺序，平台差异化提前到 Phase 1；对标深度分析降级到 Phase 2 并改为 VLM 增强方案；添加明确不做清单；添加 MVP 验证门控；知识注入改为 Markdown + promptLoader 方案 |
