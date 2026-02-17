# 实施路线图

## 总览

```
Phase 0        Phase 1        Phase 2        Phase 3        Phase 4
(立即)         (1-2周)        (2-4周)        (1-2月)        (持续)
   │              │              │              │              │
   ▼              ▼              ▼              ▼              ▼
知识注入      对标分析升级    平台差异化     数据闭环       持续优化
```

---

## Phase 0: 知识库注入 (立即开始，0-1周)

### 目标
将现有的 best practice 文档转化为结构化知识库，注入生成流程。

### 任务清单

#### 0.1 UGC 知识库结构化
- [ ] 解析 `reference/ugc/SKILL.md` 为结构化数据
- [ ] 建立 `server/knowledge/ugcKnowledge.js`
- [ ] 包含：Hook 类型库、CTA 策略库、格式模板库

```javascript
// 交付物: server/knowledge/ugcKnowledge.js
module.exports = {
  hooks: {
    pattern_interrupt: ["你一直都做错了", "大多数人不知道"],
    curiosity_gap: ["三秒钟告诉你", "最后一个方法太关键"],
    movement: ["等等别划走", "先看完这个"]
  },
  ctas: {
    soft: ["试试看吧", "感兴趣的可以看看"],
    hard: ["点击链接立即购买", "限时优惠"],
    urgency: ["仅剩三天", "最后机会"]
  },
  platforms: {
    tiktok: { pace: 'fast', hook_window: '1-2s', trend_importance: 'critical' },
    instagram: { pace: 'moderate', hook_window: '1-3s', trend_importance: 'high' },
    youtube: { pace: 'informative', hook_window: '2-3s', trend_importance: 'medium' }
  }
};
```

#### 0.2 提示词模板升级
- [ ] 改造 `geminiService.js` 的提示词模板
- [ ] 注入 UGC 知识库
- [ ] 添加平台感知参数

```javascript
// 改造: server/services/geminiService.js
const ugcKnowledge = require('../knowledge/ugcKnowledge');

function buildEnhancedPrompt(basePrompt, platform = 'tiktok') {
  const platformConfig = ugcKnowledge.platforms[platform];
  const hooks = ugcKnowledge.hooks;

  return `
${basePrompt}

【专业创作指导】
平台特性: ${JSON.stringify(platformConfig)}
Hook 参考: ${JSON.stringify(hooks)}
CTA 策略: ${JSON.stringify(ugcKnowledge.ctas)}

请根据以上专业指导优化输出内容。
`;
}
```

#### 0.3 验证
- [ ] 测试生成内容的专业度提升
- [ ] 对比升级前后的输出质量

---

## Phase 1: 对标分析升级 (1-3周)

### 目标
集成 video-psychoanalysis 的核心能力，实现对标视频深度分析。

### 架构设计

```
reference/video-psychoanalysis/
           │
           ▼ 迁移/适配
server/services/deepAnalysis/
├── frameExtractor.js      ← frame_extractor.py
├── shotDetector.js        ← shot_detector.py
├── emotionAnalyzer.js     ← emotion_analyzer.py
├── characterTracker.js    ← character_tracker.py
├── audioAnalyzer.js       ← audio_analyzer.py (可选)
└── reportGenerator.js     ← report_generator.py
```

### 任务清单

#### 1.1 帧提取服务
- [ ] 创建 `server/services/deepAnalysis/frameExtractor.js`
- [ ] 集成 `fluent-ffmpeg` 关键帧提取
- [ ] 实现场景变化检测

```javascript
// 新增: server/services/deepAnalysis/frameExtractor.js
const ffmpeg = require('fluent-ffmpeg');

class FrameExtractor {
  async extractKeyFrames(videoPath, options = {}) {
    const { sceneThreshold = 0.3, minInterval = 1 } = options;

    // 使用 ffmpeg 提取关键帧
    // 基于 scene detection

    return {
      frames: [
        { timestamp: 0, path: 'frame_000.jpg', sceneType: 'intro' },
        { timestamp: 3.5, path: 'frame_001.jpg', sceneType: 'hook' },
        // ...
      ]
    };
  }
}
```

#### 1.2 镜头检测服务
- [ ] 创建 `server/services/deepAnalysis/shotDetector.js`
- [ ] 使用 VLM 分析帧的镜头特性
- [ ] 输出结构化镜头数据

```javascript
// 新增: server/services/deepAnalysis/shotDetector.js
class ShotDetector {
  constructor(vlmClient) {
    this.client = vlmClient;
  }

  async detectShot(framePath) {
    const prompt = `
分析这张视频帧的镜头特性:
- 景别: 远景/全景/中景/近景/特写
- 镜头角度: 平视/仰视/俯视/荷兰角
- 运镜: 固定/推/拉/摇/移/跟/环绕
`;

    return this.client.analyze(framePath, prompt);
  }
}
```

#### 1.3 情绪分析服务 (核心)
- [ ] 创建 `server/services/deepAnalysis/emotionAnalyzer.js`
- [ ] 实现情感轨迹分析
- [ ] 实现角色心理深度分析

```javascript
// 新增: server/services/deepAnalysis/emotionAnalyzer.js
class EmotionAnalyzer {
  /**
   * 分析情感轨迹
   * 核心价值: 理解视频"为什么有效"
   */
  async analyzeEmotionalArc(frames) {
    const emotions = [];

    for (const frame of frames) {
      const emotion = await this.detectEmotion(frame);
      emotions.push({
        timestamp: frame.timestamp,
        emotion: emotion.type,
        intensity: emotion.intensity
      });
    }

    return {
      arc: this.buildArc(emotions),
      peakMoment: this.findPeak(emotions),
      successPattern: this.inferPattern(emotions)
    };
  }

  /**
   * 角色心理分析
   */
  async analyzeCharacterPsychology(frames, character) {
    // 分析性格特质
    // 分析内心冲突
    // 分析行为动机
  }
}
```

#### 1.4 集成到 Pipeline
- [ ] 修改 `pipelineOrchestrator.js` 集成深度分析
- [ ] 在对标解析后调用深度分析
- [ ] 将分析结果注入创作约束

```javascript
// 改造: server/services/pipelineOrchestrator.js
const { DeepAnalyzerService } = require('./deepAnalysis');

async function prepareSharedData(projectId, project, projectDir, fissionConfig) {
  // ... 现有代码 ...

  // 新增: 深度分析
  if (sharedData.videoParse) {
    const deepAnalyzer = new DeepAnalyzerService();
    sharedData.deepAnalysis = await deepAnalyzer.analyzeDeep(refVideoPath);
  }
}
```

#### 1.5 验证
- [ ] 测试对标视频深度分析完整流程
- [ ] 验证情感轨迹提取准确性
- [ ] 对比深度分析前后的创作质量

---

## Phase 2: 平台差异化 (2-4周)

### 目标
实现平台感知的内容生成策略。

### 任务清单

#### 2.1 平台策略服务
- [ ] 创建 `server/services/platformStrategyService.js`
- [ ] 定义各平台的生成规则

#### 2.2 平台适配器
- [ ] TikTok 适配器
- [ ] Instagram 适配器
- [ ] YouTube Shorts 适配器
- [ ] 小红书适配器 (可选)

#### 2.3 UI 支持
- [ ] 前端平台切换组件
- [ ] 平台差异可视化预览

---

## Phase 3: 数据驱动闭环 (1-2月)

### 目标
建立投放效果反馈闭环，实现数据驱动优化。

### 任务清单

#### 3.1 数据采集接口
- [ ] 定义效果数据 Schema
- [ ] 实现数据导入 API
- [ ] 支持批量导入

#### 3.2 分析引擎
- [ ] 创建 `server/services/performanceAnalyticsService.js`
- [ ] 实现成功模式提取
- [ ] 实现失败模式识别

#### 3.3 优化建议系统
- [ ] 将分析结果注入生成流程
- [ ] 生成个性化优化建议

---

## Phase 4: 持续优化 (持续)

### 目标
建立持续迭代机制。

### 任务清单

- [ ] 定期评估知识库更新
- [ ] 监控生成质量指标
- [ ] 用户反馈收集机制
- [ ] 竞品动态跟踪

---

## 里程碑与验收标准

| Phase | 完成标志 | 验收标准 |
|-------|---------|---------|
| Phase 0 | 知识库上线 | 生成内容包含 Hook/CTA 专业指导 |
| Phase 1 | 深度分析上线 | 对标视频输出情感轨迹报告 |
| Phase 2 | 平台差异化上线 | 同内容不同平台输出差异 >30% |
| Phase 3 | 数据闭环上线 | 能基于历史表现优化生成 |
| Phase 4 | 持续迭代 | 每月质量指标提升 >5% |

---

## 资源需求

### 人力

| 角色 | Phase 0 | Phase 1 | Phase 2 | Phase 3 |
|------|---------|---------|---------|---------|
| 后端开发 | 0.5人 | 1人 | 0.5人 | 1人 |
| 前端开发 | 0.25人 | 0.25人 | 0.5人 | 0.25人 |
| AI/算法 | 0.25人 | 0.5人 | 0.25人 | 0.5人 |

### 技术依赖

- `fluent-ffmpeg`: 视频帧提取
- OpenCV (可选): 高级图像处理
- 扩展 Gemini API 配额

---

## 风险与缓解

| 风险 | 可能性 | 影响 | 缓解措施 |
|------|--------|------|----------|
| 深度分析 API 成本过高 | 中 | 高 | 实现分级分析，按需调用 |
| 情感分析准确性不足 | 中 | 中 | 结合规则引擎校准 |
| 平台规则变化 | 中 | 低 | 规则可配置，快速更新 |
| 用户数据隐私 | 低 | 高 | 本地处理，匿名化 |
