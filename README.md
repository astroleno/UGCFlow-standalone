# UGC Flow

UGC 广告视频生产工作流 - 从产品图到剪映草稿的完整自动化流程

## 快速开始

### 1. 安装依赖

```bash
# 安装根目录依赖（后端）
npm install

# 安装前端依赖
cd frontend && npm install
```

### 2. 配置环境变量

复制 `.env` 文件并填入你的 API Keys：

```bash
# 必需
GEMINI_API_KEY=your_gemini_key
YUNWU_KEY=your_yunwu_key

# 可选（视频生成）
APIMART_KEY=your_apimart_key

# 可选（图片上传到 COS）
COS_SECRET_ID=your_cos_secret_id
COS_SECRET_KEY=your_cos_secret_key
COS_REGION=ap-shanghai
COS_BUCKET=your_bucket_name
```

### 3. 启动开发服务器

```bash
# 同时启动后端（默认起始端口 6689）和前端（默认起始端口 6688）
npm run dev:all
# 或者使用 pnpm（效果相同）
pnpm dev:all
```

`dev:all` 会在端口被占用时自动选择下一个可用端口，并在终端打印最终访问地址（前端与后端）。

或者分别启动：

```bash
# 终端 1: 启动后端
npm run server

# 终端 2: 启动前端
npm run dev
```

### 4. 访问应用

打开浏览器访问：http://localhost:3000

## 工作流程

1. **Step 1: 上传产品** - 上传产品图片，可选填写产品介绍和目标客群
2. **Step 2: 商品分析** - AI 分析产品特点，生成营销文案
3. **Step 3: 人物形象** - 生成最适合推广产品的 UGC 人物形象
4. **Step 4: 九宫格** - 生成产品使用场景的九宫格分镜
5. **Step 5: 首尾帧** - 从九宫格中选择或调试首尾帧
6. **Step 6: 视频生成** - 使用首帧或首尾帧生成视频
7. **Step 7: 导出草稿** - 打包导出到剪映草稿目录

## 项目结构

```
ugc-flow/
├── frontend/              # 前端应用
│   ├── components/
│   │   ├── steps/         # 7 个步骤组件
│   │   └── ui/            # UI 组件库
│   ├── services/
│   │   └── api.ts         # API 封装
│   ├── types.ts           # TypeScript 类型定义
│   └── constants.ts        # 常量配置
├── server/                # 后端服务
│   ├── routes/            # API 路由
│   ├── services/          # 业务逻辑服务
│   └── index.js           # Express 主入口
├── prompt/                # 提示词模板
│   ├── 1_ProductAnalysis.md
│   ├── 2_PersonaGenerator.md
│   ├── 3_GridPrompter.md
│   └── 4_VideoPrompter.md
└── public/                # 静态资源（项目数据）
```

## API 端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/upload` | POST | 上传产品图 |
| `/api/analyze` | POST | VLM 商品分析 |
| `/api/persona` | POST | 生成人物形象 |
| `/api/persona/image` | POST | 生成人物图片 |
| `/api/grid` | POST | 生成九宫格 |
| `/api/grid/split` | POST | 裁剪九宫格 |
| `/api/video/generate` | POST | 生成视频 |
| `/api/video/status` | GET | 查询视频状态 |
| `/api/draft/export` | POST | 导出草稿 |
| `/api/draft/download` | GET | 下载草稿 ZIP |

## 开发说明

### 后端端口
- 默认端口：3002
- 可通过 `.env` 中的 `PORT` 修改

### 前端端口
- 默认端口：3000
- API 代理自动转发到后端

### 提示词位置
- 提示词文件位于 `prompt/` 目录
- 已融合优化，包含完整的 System Prompt 和 User Prompt 模板

## 裂变模式（Seedance）

裂变极速模式支持客群 × 场景 × 调性 × 模板 × 平台 × 地域的笛卡尔积裂变。AI 分析商品后返回的**客群、场景、调性**建议会：

- **持久化存储**：编辑后自动保存草稿到 `fission_config`，刷新页面不丢失
- **恢复逻辑**：进入页面时优先从 `fission_config` 恢复；若无则从商品分析的 `fission_suggestions` 填入
- **评估筛选（Step 2）**：支持按等级/分数排序，以及按六维度（客群、场景、调性、模板、平台、地域）筛选和排序
- **勾选持久化**：用户勾选的变体 ID 自动保存到 `evaluation_selection`，刷新后可恢复
- **按筛选生成**：点击「生成 X 个变体」后，仅对勾选且通过筛选的变体并发生成策略与提示词；结果总览只显示参与生成的变体，进度按选中数量计算
- **六维度笛卡尔积**：客群 × 场景 × 调性 × 模板 × 平台 × 地域，全部传入策略生成；未选平台/地域时对应为空
- **语言推断**：未标注语言/地域时默认 **en-US 美式英语**；客群含中文→zh-CN；地域为印尼/泰国/越南/沙特等时按当地语言

相关 API：
- `PUT /api/projects/:id/fission-draft` 保存裂变草稿
- `PUT /api/fission/evaluation-selection` 保存 Step2 勾选（前端防抖自动调用）

## 注意事项

1. **API Keys**: 确保在 `.env` 中配置了 `GEMINI_API_KEY` 和 `YUNWU_KEY`
2. **图片生成**: 九宫格图片生成功能需要接入实际的图片生成 API（当前返回提示词）
3. **视频生成**: 支持 Yunwu 和 APIMart 两个服务商，优先使用 Yunwu
4. **剪映草稿**: 默认导出到系统剪映目录，可通过 `CUSTOM_EXPORT_PATH` 自定义

## 故障排查

### 后端启动失败
- 检查端口 3002 是否被占用
- 检查 `.env` 文件是否存在且格式正确
- 可用命令查看端口占用：`lsof -nP -iTCP:3002-3200 -sTCP:LISTEN`

### 前端启动失败
- 检查 Node.js 版本（需要 >= 18.0.0）
- 运行 `cd frontend && npm install` 重新安装依赖

### API 请求失败
- 检查后端服务是否启动
- 检查 API Key 是否配置正确
- 查看浏览器控制台和服务器日志

## 许可证

MIT
