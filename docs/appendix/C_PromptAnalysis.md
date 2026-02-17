# 提示词深度分析

## 1. 当前提示词架构

### 1.1 核心 Schema 定义

#### STORY_DESIGN_SCHEMA (剧本设计)

```javascript
// 当前定义 (server/services/geminiService.js)
const STORY_DESIGN_SCHEMA = {
  // 结构设计
  structure_type: "叙事结构类型",
  opening_hook: "开场设计",
  main_content: "主要内容",
  ending_cta: "结尾号召",

  // 镜头语言
  shot_type: "镜头类型: 远景/全景/中景/近景/特写",
  camera_movement: "运镜: 固定/推/拉/摇/移/跟",
  camera_angle: "角度: 平视/仰视/俯视",

  // 视觉元素
  visual_style: "视觉风格",
  lighting: "光线设计",
  color_tone: "色调"
};
```

**评估**:
- ✅ 结构完整，覆盖基本要素
- ⚠️ 字段定义良好，但无自动检测支持
- ❌ 缺乏心理学/电影学专业维度
- ❌ 无平台差异化参数

---

#### PERSONA_SCHEMA (人物画像)

```javascript
// 当前定义
const PERSONA_SCHEMA = {
  name: "角色名称",
  age: "年龄段",
  gender: "性别",
  traits: ["性格特点"],
  background: "背景故事",
  motivation: "行为动机",
  appearance: "外貌描述"
};
```

**评估**:
- ⚠️ 通用模板，缺乏深度
- ❌ 无性格特质的专业模型（如 OCEAN 五因素）
- ❌ 无角色冲突/成长弧线设计
- ❌ 无对标视频角色提取支持

---

### 1.2 提示词生成流程

```
用户输入
    │
    ▼
┌─────────────────┐
│ 商品分析        │ → analyzeProduct()
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 对标解析        │ → parseReferenceVideo() (可选)
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 人物画像        │ → generatePersona()
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 剧本设计        │ → generateStoryboard()
└─────────────────┘
```

**问题**:
- 各步骤独立执行，无上下文学习
- 提示词模板静态，无知识注入
- 输出质量高度依赖底层模型

---

## 2. 参考提示词技巧分析

### 2.1 UGC/SKILL.md 关键指导

#### Hook 设计指导

```markdown
## Hook (First 1-3 Seconds)
- Must stop the scroll—pattern interrupt or curiosity gap
- Face close to camera—creates intimacy, attention
- Movement in first frame—static = scroll past
- Text overlay reinforces hook—works with sound off
- Controversial or surprising statement—triggers engagement
```

**可转化为提示词增强**:
```javascript
const HOOK_GUIDANCE = `
【开场 Hook 设计原则】
- 模式打破: 颠覆预期的开场，如"你一直都做错了..."
- 信息缺口: 制造悬念，如"三秒钟告诉你为什么..."
- 动态开场: 避免静态首帧，确保有动作
- 面部特写: 拉近观众距离，建立亲密感
- 争议声明: 触发讨论欲，如"这个产品有坑..."

请根据以上原则设计你的开场 Hook，确保在 1-3 秒内抓住观众注意力。
`;
```

#### 平台差异化指导

```markdown
## Platform Specifics
- TikTok: trends matter, sounds matter, fast pace
- Instagram Reels: slightly more polished acceptable, older demo
- YouTube Shorts: can be more informational, longer retention
```

**可转化为提示词增强**:
```javascript
const PLATFORM_GUIDANCE = {
  tiktok: `
【TikTok 平台特性】
- 节奏: 快 (平均观看时长 8-12s)
- 趋势: 关键，需关注 trending sounds
- 开场: 1-2 秒抓住注意力
- 风格: 原生、真实、非精致
- 避免: 过于精致、画外音太专业、节奏慢
`,
  instagram: `
【Instagram Reels 平台特性】
- 节奏: 中等 (平均观看时长 10-15s)
- 视觉: 可稍精致，注重美感
- 开场: 1-3 秒
- 风格: 生活化、精致真实
- 避免: 过于粗糙、硬广感、忽视视觉美感
`,
  youtube: `
【YouTube Shorts 平台特性】
- 节奏: 信息型 (可更长)
- 内容: 强调信息价值
- 开场: 2-3 秒，预告价值
- 风格: 清晰、专业、有帮助
- 避免: 忽视内容价值、过于娱乐化、无实质信息
`
};
```

---

### 2.2 jimeng-video 提示词技巧

#### 镜头运动描述

```markdown
## 镜头运动
- 推镜头 (Push In): 放大情绪，聚焦主体
- 拉镜头 (Pull Out): 展现环境，建立空间
- 摇镜头 (Pan): 跟随运动，连接空间
- 移镜头 (Dolly): 流动感，电影质感
- 跟镜头 (Follow): 代入感，第一人称
- 环绕镜头 (Orbit): 炫技感，震撼效果
```

**可转化为提示词增强**:
```javascript
const CAMERA_MOVEMENT_GUIDANCE = `
【专业运镜指导】
- 推镜头: 用于强调情绪、聚焦关键元素
- 拉镜头: 用于展现全貌、建立场景认知
- 摇镜头: 用于跟随运动主体、连接空间关系
- 移镜头: 用于创造流动感、提升电影质感
- 跟镜头: 用于创造代入感、第一人称视角
- 环绕镜头: 用于炫技展示、创造震撼效果

选择运镜时考虑:
1. 当前场景的情绪需求
2. 信息传递的目标
3. 观众的期待与惊喜
`;
```

---

### 2.3 seedance-prompt-skill 提示词技巧

#### 质量控制关键词

```markdown
## 质量增强词 (Positive)
- cinematic lighting
- high quality
- detailed texture
- professional color grading
- sharp focus

## 避免元素 (Negative)
- blurry
- low quality
- distorted
- unnatural
- oversaturated
```

**可转化为提示词后处理**:
```javascript
class PromptEnhancer {
  enhanceQuality(basePrompt) {
    const positiveKeywords = [
      'cinematic lighting',
      'high quality',
      'detailed texture',
      'professional color grading',
      'sharp focus'
    ];

    const negativeKeywords = [
      'blurry', 'low quality', 'distorted', 'unnatural'
    ];

    return {
      positive: `${basePrompt}, ${positiveKeywords.join(', ')}`,
      negative: negativeKeywords.join(', ')
    };
  }
}
```

---

## 3. 提示词升级方案

### 3.1 架构升级

```
当前架构:
┌─────────────────────────────────────┐
│ 静态模板 → 模型调用 → 原始输出      │
└─────────────────────────────────────┘

升级架构:
┌─────────────────────────────────────┐
│ 知识库注入 → 专业模板构建           │
│      ↓                              │
│ 上下文组装（对标+商品+人物）         │
│      ↓                              │
│ 模型调用                            │
│      ↓                              │
│ 质量后处理（关键词增强）             │
│      ↓                              │
│ 平台适配（差异化转换）               │
│      ↓                              │
│ 最终输出                            │
└─────────────────────────────────────┘
```

### 3.2 增强提示词模板

```javascript
// 升级后的剧本生成提示词
function buildEnhancedStoryboardPrompt(params) {
  const { product, persona, reference, platform } = params;

  return `
你是短视频内容创作专家，请设计一个 ${platform} 平台的短视频剧本。

【专业知识注入】
${UGC_KNOWLEDGE[platform]}

【商品信息】
${JSON.stringify(product)}

【人物画像】
${JSON.stringify(persona)}

${reference ? `
【对标分析】
情感轨迹: ${reference.emotionalArc}
镜头风格: ${reference.shotStyle}
成功要素: ${reference.successFactors}
` : ''}

【输出要求】
结构化输出以下字段:
${JSON.stringify(STORY_DESIGN_SCHEMA, null, 2)}

【开场 Hook】
请特别关注前 3 秒的设计，确保能够:
1. 打破用户预期 (pattern interrupt)
2. 制造信息缺口 (curiosity gap)
3. 快速建立情绪连接

【结尾 CTA】
设计明确的行动号召，类型:
- ${platform === 'tiktok' ? '软性引导' : '中等强度'}
- 口播 + 屏幕文字双重呈现

【运镜设计】
选择适合当前场景的专业运镜，避免单一固定镜头。
`;
}
```

### 3.3 平台适配模板

```javascript
class PlatformAdapter {
  adapt(content, targetPlatform) {
    const adaptations = {
      tiktok: {
        hook: { maxLength: 2, type: 'immediate' },
        pace: 'fast',
        tone: 'casual_trendy',
        cta: { type: 'soft' }
      },
      instagram: {
        hook: { maxLength: 3, type: 'visual_story' },
        pace: 'moderate',
        tone: 'lifestyle',
        cta: { type: 'medium' }
      },
      youtube: {
        hook: { maxLength: 3, type: 'value_preview' },
        pace: 'informative',
        tone: 'helpful',
        cta: { type: 'subscribe' }
      }
    };

    const rules = adaptations[targetPlatform];
    return this.applyRules(content, rules);
  }

  applyRules(content, rules) {
    // 转换内容以符合平台规则
    return {
      ...content,
      hook: this.adaptHook(content.hook, rules.hook),
      pacing: rules.pace,
      tone: rules.tone,
      cta: this.adaptCTA(content.cta, rules.cta)
    };
  }
}
```

---

## 4. 提示词评估指标

### 4.1 质量评估维度

| 维度 | 评估标准 | 当前得分 | 目标得分 |
|------|---------|---------|---------|
| 专业度 | 行业术语使用正确率 | 60% | 95% |
| 结构化 | 输出符合 Schema | 80% | 100% |
| Hook 效果 | 开场设计吸引力 | 40% | 85% |
| CTA 清晰度 | 行动号召明确性 | 50% | 90% |
| 平台适配 | 差异化程度 | 20% | 80% |
| 可执行性 | 生产指导明确性 | 70% | 90% |

### 4.2 对比测试方法

```
测试集: 10 个典型商品 + 3 个平台
├── 对比组 1: 当前提示词
├── 对比组 2: 知识注入后
└── 对比组 3: 知识注入 + 平台适配

评估指标:
├── 人工评分 (1-5)
├── AI Score
└── 实际投放效果 (如有)
```
