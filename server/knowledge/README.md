# UGCFlow 知识库

本目录存储专业知识库，供 promptLoader.js 加载并注入到提示词中。

## 目录结构

```
server/knowledge/
├── ugc-hooks.md          # Hook 设计原则和类型库
├── ugc-cta.md            # CTA 策略库
├── ugc-formats.md        # 有效格式库
├── ugc-authenticity.md   # 真实性指导原则
├── camera-movements.md   # 专业运镜术语
├── quality-keywords.md   # 质量增强词
├── emotional-arc.md      # 情绪弧线设计
└── platforms/            # 平台差异化配置
    ├── tiktok.md
    ├── instagram.md
    └── youtube-shorts.md
```

## 使用方式

\`\`\`javascript
const { loadKnowledge, loadKnowledgeSection } = require('../promptLoader');

// 加载完整知识库
const hooks = loadKnowledge('ugc-hooks');

// 加载特定章节
const curiosityGap = loadKnowledgeSection('ugc-hooks', 'curiosity_gap');
\`\`\`

## 维护指南

1. **格式规范**: 每个 Markdown 文件使用 \`## section_name\` 定义可检索章节
2. **更新频率**: 每月评估并更新内容
3. **来源标注**: 重要的专业知识应标注来源（如 UGC/SKILL.md）
