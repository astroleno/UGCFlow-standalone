# 参考资料映射表

## 1. video-psychoanalysis 目录

### 文件清单

| 文件 | 功能描述 | 适配优先级 | 目标文件 |
|------|---------|-----------|---------|
| `scripts/frame_extractor.py` | 关键帧提取，场景检测 | P0 | `server/services/deepAnalysis/frameExtractor.js` |
| `scripts/shot_detector.py` | 镜头检测（景别/角度/运镜） | P0 | `server/services/deepAnalysis/shotDetector.js` |
| `scripts/emotion_analyzer.py` | 情感轨迹/心理分析 | P0 | `server/services/deepAnalysis/emotionAnalyzer.js` |
| `scripts/character_tracker.py` | 角色追踪/关系分析 | P1 | `server/services/deepAnalysis/characterTracker.js` |
| `scripts/audio_analyzer.py` | 音频分析 | P2 | `server/services/deepAnalysis/audioAnalyzer.js` |
| `scripts/report_generator.py` | HTML 报告生成 | P1 | `server/services/deepAnalysis/reportGenerator.js` |
| `scripts/doubao_client.py` | 豆包 API 客户端 | 参考 | 可复用 Gemini 客户端 |
| `scripts/config.py` | 配置管理 | 参考 | 合并到 `server/config.js` |
| `scripts/main.py` | 主入口 | 参考 | 集成到 Pipeline |

### 核心能力映射

```
video-psychoanalysis                    UGCFlow (目标状态)
         │                                       │
         │  frame_extractor.py                   ▼
         ├──────────────────────────────► frameExtractor.js
         │
         │  shot_detector.py                    ▼
         ├──────────────────────────────► shotDetector.js
         │
         │  emotion_analyzer.py                 ▼
         ├──────────────────────────────► emotionAnalyzer.js
         │                                        │
         │                                        ▼
         │                              注入 STORY_DESIGN_SCHEMA
         │
         │  character_tracker.py                ▼
         └──────────────────────────────► characterTracker.js
                                            │
                                            ▼
                                    注入 PERSONA_SCHEMA
```

---

## 2. UGC/SKILL.md 映射

### 内容结构

```
reference/ugc/SKILL.md
│
├── Hook (First 1-3 Seconds)
│   └── 映射 → server/knowledge/ugcKnowledge.js:hooks
│
├── Authenticity Over Production
│   └── 映射 → 提示词模板中的"真实性"指导
│
├── Formats That Work
│   └── 映射 → server/knowledge/formatTemplates.js
│
├── Platform Specifics
│   └── 映射 → server/services/platformStrategyService.js
│
├── Trends and Sounds
│   └── 映射 → (需新增) soundStrategyService.js
│
├── Call to Action
│   └── 映射 → server/knowledge/ugcKnowledge.js:ctas
│
├── Testing and Iteration
│   └── 映射 → 已存在于裂变架构中
│
└── Metrics That Matter
    └── 映射 → (需新增) performanceMetricsService.js
```

### 具体映射表

| 章节 | 关键内容 | 目标位置 | 当前状态 |
|------|---------|---------|---------|
| Hook | pattern_interrupt, curiosity_gap | ugcKnowledge.hooks | ❌ 未吸纳 |
| Authenticity | iPhone quality, natural speech | 提示词指导 | ❌ 未吸纳 |
| Formats | Problem→Solution, Tutorial | formatTemplates.js | ❌ 未吸纳 |
| Platform | TikTok/Reels/Shorts 差异 | platformStrategyService | ⚠️ 部分 |
| Trends | trending sounds, trend timing | soundStrategyService | ❌ 未吸纳 |
| CTA | soft/hard/urgency | ugcKnowledge.ctas | ❌ 未吸纳 |
| Testing | multiple hooks, iterate on winners | 裂变架构 | ✅ 已吸纳 |
| Metrics | hook_rate, watch_time | performanceMetricsService | ⚠️ 部分 |

---

## 3. jimeng-video/SKILL.md 映射

### 内容结构

```
reference/jimeng-video/SKILL.md
│
├── 镜头运动描述
│   └── 推/拉/摇/移/跟 → STORY_DESIGN_SCHEMA.camera_movement
│
├── 场景细节控制
│   └── 光线/材质/氛围 → 提示词模板
│
└── 风格模板化
    └── 预设风格 → (需新增) styleTemplates.js
```

### 具体映射表

| 技巧 | 描述 | 目标位置 | 当前状态 |
|------|------|---------|---------|
| 镜头运动 | 专业运镜术语 | STORY_DESIGN_SCHEMA | ⚠️ 字段有，检测无 |
| 场景控制 | 光线、氛围描述 | 视频提示词模板 | ⚠️ 通用，无专业化 |
| 风格模板 | 预设风格快速调用 | styleTemplates.js | ❌ 未实现 |
| 技术参数 | 分辨率、帧率 | 配置文件 | ⚠️ 部分可配置 |

---

## 4. seedance-prompt-skill/SKILL.md 映射

### 内容结构

```
reference/songguoxs-seedance-prompt-skill/SKILL.md
│
├── 专业术语库
│   └── 技术词汇 → 提示词增强
│
├── 技术参数控制
│   └── 分辨率/帧率/时长 → 视频生成配置
│
└── 质量控制关键词
    └── 质量增强词 → 提示词后处理
```

### 具体映射表

| 技巧 | 描述 | 目标位置 | 当前状态 |
|------|------|---------|---------|
| 专业术语 | 技术词汇表 | 提示词词汇库 | ❌ 未吸纳 |
| 技术参数 | 分辨率、帧率 | 视频生成配置 | ⚠️ 部分支持 |
| 质量关键词 | positive/negative 提示 | 提示词后处理 | ❌ 未实现 |

---

## 5. ai-social-media-content/SKILL.md 映射

### 内容结构

```
reference/ai-social-media-content/SKILL.md
│
├── 社媒内容策略
│   └── 平台特定策略 → platformStrategyService
│
├── 话题设计
│   └── 热点话题 → topicSuggestionService
│
└── 内容日历
    └── 发布时机 → (需新增) schedulingService
```

### 具体映射表

| 技巧 | 描述 | 目标位置 | 当前状态 |
|------|------|---------|---------|
| 社媒策略 | 平台内容策略 | platformStrategyService | ⚠️ 基础框架 |
| 话题设计 | 热点/趋势话题 | topicSuggestionService | ❌ 未实现 |
| 发布时机 | 最佳发布时间 | schedulingService | ❌ 未实现 |

---

## 6. 目标文件分析

### 20260213T175328--xray-tiktok-video-auto-production__read.md

此文件为对标目标文件，包含完整的项目背景和期望。

**关键期望提取**:

| 期望维度 | 具体内容 | 当前满足度 |
|---------|---------|-----------|
| 自动化 | Pipeline 编排 + 并行生成 | ✅ 70% |
| 对标 | VLM 视频解析 | ⚠️ 30%（仅表面） |
| 裂变 | 笛卡尔积变体 + 预评估 | ✅ 80% |
| 降低决策成本 | AI Score + 用户选择 | ✅ 60% |
| 专业价值 | 非"提示词拼凑" | ⚠️ 40% |

---

## 7. 综合映射图谱

```
                    参考知识源                          目标实现
                    ───────────                        ──────────

reference/
│
├── video-psychoanalysis/ ──────────────────────────► server/services/deepAnalysis/
│   │                                                    ├── frameExtractor.js
│   │                                                    ├── shotDetector.js
│   │                                                    ├── emotionAnalyzer.js
│   │                                                    ├── characterTracker.js
│   │                                                    └── reportGenerator.js
│   │
│   └── 能力注入 ───────────────────────────────────► 提示词 Schema 增强
│                                                        └── STORY_DESIGN_SCHEMA
│                                                        └── PERSONA_SCHEMA
│
├── ugc/SKILL.md ───────────────────────────────────► server/knowledge/
│   │                                                    ├── ugcKnowledge.js (hooks, ctas)
│   │                                                    └── formatTemplates.js
│   │
│   └── 平台差异 ───────────────────────────────────► server/services/
│                                                        └── platformStrategyService.js
│
├── jimeng-video/SKILL.md ──────────────────────────► 提示词模板
│   │                                                    └── 视频生成提示词增强
│   │
│   └── 风格模板 ───────────────────────────────────► (新增)
│                                                        └── styleTemplates.js
│
├── seedance-prompt-skill/SKILL.md ─────────────────► 提示词后处理
│                                                        └── promptEnhancerService.js
│
└── ai-social-media-content/SKILL.md ───────────────► (新增)
                                                         ├── topicSuggestionService.js
                                                         └── schedulingService.js
```
