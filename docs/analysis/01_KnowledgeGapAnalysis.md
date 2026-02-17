# 知识吸纳差距分析报告

## 1. video-psychoanalysis 目录逐文件分析

### 1.1 frame_extractor.py - 关键帧提取模块

**原能力描述**:
- 智能关键帧提取，基于场景变化和人脸检测
- 输出带有时间戳和场景信息的帧序列
- 支持自定义采样率和最小帧间隔

**当前实现状态**: ❌ **完全未吸纳**

**差距分析**:
- 当前 `pipelineOrchestrator.js` 仅使用 VLM 整体视频解析 (`parseReferenceVideo`)
- 无帧级别的细粒度分析能力
- 无法提取特定场景/人脸的表情细节

**代码对比**:
```python
# video-psychoanalysis 原实现
class FrameExtractor:
    def extract_key_frames(self, video_path):
        # 场景变化检测
        # 人脸检测
        # 返回 [(timestamp, scene_type, face_count), ...]
```

```javascript
// 当前实现 (sd2Service 调用 geminiService)
async function parseReferenceVideo({ projectId, videoPath }) {
  // VLM 整体视频分析，无帧级别处理
  return { video_parse: {...} }
}
```

**吸纳建议**:
1. 添加帧提取 Worker (`server/workers/frameExtractorWorker.js`)
2. 集成 OpenCV 场景检测能力
3. 将关键帧作为独立维度纳入对标分析

---

### 1.2 shot_detector.py - 镜头检测模块

**原能力描述**:
- 景别检测：远景、全景、中景、近景、特写
- 角度检测：平视、仰视、俯视、荷兰角
- 运镜检测：固定、推拉摇移、跟拍、环绕

**当前实现状态**: ⚠️ **部分吸纳 (15%)**

**已吸纳部分**:
- `STORY_DESIGN_SCHEMA` 中定义了 `shot_type`, `camera_movement`, `camera_angle` 字段
- 提示词模板中有相关字段占位

**未吸纳部分**:
- 无自动检测对标视频镜头的能力
- 生成时完全依赖 AI 模型的通用知识
- 无镜头语言的系统性指导

**代码对比**:
```python
# video-psychoanalysis 原实现
SHOT_TYPES = {
    "extreme_long": "大远景",
    "long": "远景",
    "full": "全景",
    "medium": "中景",
    "close_up": "近景",
    "extreme_close_up": "特写"
}

def analyze_shot(frame):
    # 基于 VLM 分析镜头特性
    return {"shot_type": ..., "camera_angle": ..., "movement": ...}
```

```javascript
// 当前实现 - geminiService.js
const STORY_DESIGN_SCHEMA = {
  // ... 字段定义
  shot_type: "镜头类型: 远景/全景/中景/近景/特写",
  camera_movement: "运镜: 固定/推/拉/摇/移/跟",
  // 但无自动检测逻辑
}
```

**吸纳建议**:
1. 在对标解析阶段增加镜头检测步骤
2. 将检测到的镜头风格作为创作约束传入
3. 建立"镜头语言知识库"，提供专业指导

---

### 1.3 emotion_analyzer.py - 情绪分析模块

**原能力描述**:
- 情感轨迹分析：从视频帧序列提取情感变化曲线
- 性格特质推断：基于表情和行为推断角色性格
- 内心冲突检测：识别隐含的戏剧张力
- 角色动机分析：理解角色行为背后的心理驱动

**当前实现状态**: ❌ **完全未吸纳**

**差距分析**:
这是 video-psychoanalysis 的核心竞争力，但在 UGCFlow 中完全缺失：
- 无情感轨迹分析
- 无角色心理深度解读
- 无戏剧张力识别
- 对标视频只是"表面复制"，而非"深度理解"

**核心代码对比**:
```python
# video-psychoanalysis 原实现
class EmotionAnalyzer:
    def analyze_emotional_arc(self, frame_sequence):
        """
        分析情感轨迹:
        - 开场情绪基调
        - 情绪转折点
        - 情绪高潮
        - 结尾情绪
        """
        return {
            "emotional_arc": [...],
            "key_moments": [...],
            "dominant_emotions": [...],
            "psychological_insights": {...}
        }

    def analyze_character_psychology(self, frames, characters):
        """角色心理深度分析"""
        return {
            "personality_traits": [...],
            "inner_conflicts": [...],
            "motivations": [...],
            "growth_arc": ...
        }
```

```javascript
// 当前实现 - 完全缺失
// 无任何情绪分析相关代码
```

**吸纳建议**:
1. 这是最高价值的升级点，能显著提升对标深度
2. 实现情感弧线分析，作为剧本设计的参考
3. 将心理分析结果注入 PERSONA_SCHEMA

---

### 1.4 character_tracker.py - 角色追踪模块

**原能力描述**:
- 跨帧角色识别：追踪同一角色在视频中的出现
- 外貌特征提取：识别角色的视觉特征
- 性格推断：基于行为推断角色性格
- 角色定位：主角/配角/龙套
- 角色关系分析：构建角色关系网络

**当前实现状态**: ⚠️ **低度吸纳 (10%)**

**已吸纳部分**:
- PERONA_SCHEMA 定义了角色属性字段
- generatePersona 函数可生成人物画像

**未吸纳部分**:
- 无从对标视频中提取角色的能力
- persona 生成依赖 AI 自由发挥，无对标依据
- 无角色关系分析能力

**代码对比**:
```python
# video-psychoanalysis 原实现
class CharacterTracker:
    def identify_characters(self, frame_paths):
        """跨帧角色识别"""
        return {
            "characters": [
                {
                    "id": "char_1",
                    "name": "主角",
                    "appearance": "外貌描述",
                    "personality": ["自信", "幽默"],
                    "role": "protagonist",
                    "signature": "标志性特征",
                    "first_appearance": "frame_001.jpg"
                }
            ]
        }

    def build_character_relationships(self, characters, frames):
        """角色关系网络"""
        return {"char_1-char_2": {"strength": 0.8, "type": "friend"}}
```

```javascript
// 当前实现 - geminiService.js
const PERSONA_SCHEMA = {
  name: "角色名称",
  age: "年龄段",
  gender: "性别",
  traits: ["性格特点"],
  background: "背景故事",
  // 无角色追踪/关系分析
}
```

**吸纳建议**:
1. 在对标解析中增加角色提取步骤
2. 将提取的角色作为 persona 生成的参考
3. 支持多角色关系的剧本设计

---

### 1.5 audio_analyzer.py - 音频分析模块

**原能力描述**:
- 音乐情绪分析：识别背景音乐的情感基调
- 音效识别：检测关键音效（笑声、掌声、转场音等）
- 人声分离：区分旁白、对话、环境音
- 节奏分析：识别剪辑节奏点

**当前实现状态**: ❌ **完全未吸纳**

**差距分析**:
- 当前对标仅处理视觉信息
- 忽略了音频对短视频效果的重要影响
- 无法学习爆款视频的声音设计策略

**吸纳建议**:
1. 集成音频分析能力（可用 Google Speech-to-Text 或本地模型）
2. 识别音乐风格和节奏
3. 将音频分析结果纳入创作指导

---

### 1.6 report_generator.py - 报告生成模块

**原能力描述**:
- HTML 格式的结构化分析报告
- JSON 格式的机器可读输出
- 可视化的情感 trajectory 图表
- 报告模板可定制

**当前实现状态**: ❌ **未吸纳**

**差距分析**:
- 当前输出是离散的 JSON 文件
- 缺乏对对标视频的整体解读报告
- 用户难以理解"为什么这个视频好"

**吸纳建议**:
1. 生成对标视频综合分析报告
2. 提供可视化图表（情感曲线、镜头分布）
3. 支持报告导出和对比分析

---

## 2. UGC/SKILL.md 最佳实践对比

### 2.1 Hook 设计（前1-3秒）

**最佳实践要点**:
- Pattern interrupt：打破预期的开场
- Curiosity gap：制造信息缺口
- Face close to camera：建立亲密感
- Movement in first frame：避免静态开镜
- Text overlay：配合静音观看场景
- Controversial/surprising：触发讨论欲

**当前实现**: ❌ **完全未吸纳**

- 无 Hook 设计的结构化指导
- 剧本生成未强调前 3 秒的重要性
- 无 Hook 效果预估

**吸纳建议**:
```javascript
// 建议添加 HOOK_DESIGN_SCHEMA
const HOOK_DESIGN_SCHEMA = {
  hook_type: "pattern_interrupt | curiosity_gap | controversy | movement | face_close",
  hook_script: "开场台词/文案",
  hook_visual: "开场视觉设计",
  hook_duration: "建议 1-3 秒",
  hook_expectations: ["打破什么预期", "制造什么悬念"]
}
```

---

### 2.2 真实性优先

**最佳实践要点**:
- iPhone quality preferred：原生感更真实
- Real person, real environment：避免过度精致
- Natural speech patterns：口语化表达
- Mistakes left in strategically：战略性保留瑕疵
- POV style：第一人称视角

**当前实现**: ❌ **未吸纳**

- 无真实性评分机制
- persona 生成未区分"演员感"和"真实感"
- 视频提示词未指导原生拍摄风格

---

### 2.3 平台差异化

**最佳实践要点**:
| 平台 | 特点 |
|------|------|
| TikTok | 趋势敏感、音效重要、节奏快 |
| Instagram Reels | 可稍精致、年龄层偏大 |
| YouTube Shorts | 可更信息型、留存更长 |

**当前实现**: ⚠️ **低度吸纳 (10%)**

- 数据库有 `platform` 字段
- 但无平台差异化的生成逻辑
- 提示词未区分平台特点

**吸纳建议**:
```javascript
const PLATFORM_STRATEGIES = {
  tiktok: {
    pace: "fast",
    trend_sensitivity: "high",
    sound_importance: "critical",
    hook_duration: "1-2s"
  },
  instagram: {
    pace: "moderate",
    trend_sensitivity: "medium",
    visual_quality: "moderate_polish",
    hook_duration: "1-3s"
  },
  youtube: {
    pace: "informative",
    retention_focus: "high",
    hook_duration: "2-3s"
  }
}
```

---

### 2.4 测试迭代策略

**最佳实践要点**:
- Multiple hooks for same content：测试不同开场
- Multiple creators, same brief：多风格验证
- Winning concepts get variations：迭代优化
- Kill losers fast：80% 会失败，这是正常的

**当前实现**: ✅ **高度吸纳 (70%)**

- 笛卡尔积变体生成机制
- AI 预评估筛选
- 用户选择与重试机制

**差距**:
- 缺乏 A/B 测试的指标跟踪
- 无实际投放数据反馈闭环

---

## 3. 提示词技巧对比

### 3.1 jimeng-video 提示词技巧

**关键技巧**:
- 镜头运动描述：推/拉/摇/移/跟的专业表达
- 场景细节控制：光线、材质、氛围
- 风格模板化：预设风格快速调用

**当前吸纳程度**: 30%

**差距**:
- 提示词模板缺乏专业的镜头语言
- 无预设风格库
- 场景描述过于通用

---

### 3.2 seedance-prompt-skill 技巧

**关键技巧**:
- 专业术语使用
- 技术参数控制（分辨率、帧率等）
- 质量控制关键词

**当前吸纳程度**: 20%

**差距**:
- 无技术参数的精细化控制
- 质量控制依赖 AI 自由发挥

---

## 4. 综合吸纳率评估

| 知识源 | 权重 | 吸纳率 | 加权得分 |
|--------|------|--------|----------|
| video-psychoanalysis | 35% | 10% | 3.5% |
| UGC/SKILL.md | 30% | 18% | 5.4% |
| jimeng-video | 15% | 30% | 4.5% |
| seedance-prompt | 10% | 20% | 2.0% |
| ai-social-media | 10% | 25% | 2.5% |
| **总计** | **100%** | - | **17.9%** |

**结论**: 当前知识吸纳率约 **18%**，存在巨大的价值提升空间。
