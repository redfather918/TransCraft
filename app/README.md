# TransCraft · 译创工坊

> YouTube 视频译制平台 / YouTube Video Translation & Dubbing Platform

> 粘贴 YouTube 链接 → AI 自动识别字幕 → 翻译中文 → 双语字幕 + AI 配音 → 导出成片

基于 AI 的 YouTube 视频二创工具，将视频译制从"数小时手工操作"降到"一键自动化"。

## 相关文档

| 文档 | 说明 |
|------|------|
| [PRD.html](../PRD.html) | 产品需求文档 — 功能定义、交互设计、里程碑 |
| [TRD.html](../TRD.html) | 技术需求文档 — 架构设计、模块划分、API 规范、部署方案 |
| README.md | 本文件 — 快速开始、部署配置、API 文档 |

---

## 快速开始（Demo 模式）

Demo 模式使用模拟数据演示完整四步流程，零依赖、零配置，开箱即用。

```bash
# 1. 安装依赖
npm install

# 2. 启动服务
node server.js

# 3. 打开浏览器
# 访问 http://localhost:3001
```

在首页输入框粘贴任意 YouTube 链接，点击「开始译制」即可体验完整流程。

---

## Real 模式部署指南

Real 模式调用真实工具链处理实际视频。需要以下配置：

### 1. 系统依赖

| 依赖 | 用途 | 安装方式 | 必需性 |
|------|------|---------|--------|
| **FFmpeg** | 视频合成、字幕嵌入、音轨合并 | `winget install FFmpeg` 或 [官网下载](https://ffmpeg.org/download.html) | 必须 |
| **yt-dlp** | 下载 YouTube 视频、提取元信息和字幕 | `pip install yt-dlp` | 必须 |
| **OpenAI Whisper** | 无字幕视频的自动语音识别 | `pip install openai-whisper` | 必须 |
| **Python 3.10+** | 运行 Whisper / yt-dlp / Demucs | [python.org](https://python.org) 下载 | 必须 |
| **Demucs** | 分离人声与背景音乐（配音时保留 BGM） | `pip install demucs` | 配音功能需要 |

安装验证：

```bash
ffmpeg -version          # 检查 FFmpeg
yt-dlp --version         # 检查 yt-dlp
whisper --help           # 检查 Whisper
```

### 2. API Key 配置

| 服务 | 用途 | 获取方式 | 必需性 |
|------|------|---------|--------|
| **DeepSeek API Key** | 字幕翻译（LLM 上下文感知翻译） | [platform.deepseek.com](https://platform.deepseek.com) 注册 | 必须 |
| **Edge-TTS** | 中文配音生成 | 免费，无需 Key（微软内置） | 配音功能需要 |
| *可选* OpenAI API Key | 备选翻译引擎 | [platform.openai.com](https://platform.openai.com) | 可选 |
| *可选* Azure Speech Key | 更高质量 TTS 配音 | [azure.microsoft.com](https://azure.microsoft.com) | 可选 |

### 3. 声音克隆（可选进阶功能）

声音克隆需要额外部署本地模型，GPU 要求较高（建议 8GB+ 显存）：

- **GPT-SoVITS** — 开源声音克隆模型，支持少量样本快速克隆
- **CosyVoice** — 阿里开源，中文效果优秀
- 用户上传 30 秒以上声音样本 → 模型推理 → 生成专属音色

### 4. 配置文件

在项目根目录创建 `.env` 文件：

```env
# 运行模式：demo | real
PIPELINE_MODE=real

# 翻译 API（必须）
DEEPSEEK_API_KEY=sk-xxxxxxxx

# 备选翻译引擎（可选）
OPENAI_API_KEY=sk-xxxxxxxx

# Azure TTS（可选，不填则用免费的 Edge-TTS）
AZURE_SPEECH_KEY=xxxxxxxx
AZURE_SPEECH_REGION=eastasia

# 处理参数
MAX_VIDEO_DURATION=1800          # 最大视频时长（秒），默认 30 分钟
WHISPER_MODEL=base               # tiny | base | small | medium | large
KEEP_BGM_BY_DEFAULT=true         # 配音时默认保留背景音乐
```

### 5. 最小可用方案

仅需以下配置即可跑通核心流程：

```
DeepSeek API Key + FFmpeg + yt-dlp + Whisper
```

完成：下载视频 → 识别字幕 → 翻译中文 → 嵌入双语字幕 → 导出成片

配音功能在此基础上额外安装 `Demucs`。声音克隆为进阶功能，可后续按需接入。

### 6. 依赖检测与模式切换

- 服务启动时自动检测系统依赖，缺失项给出安装提示
- 通过环境变量 `PIPELINE_MODE` 一键切换 demo / real 模式
- real 模式下若某依赖缺失，该步骤自动降级为 demo 模式并提示用户
- API Key 缺失时，翻译步骤报错并引导用户配置，不影响其他步骤

---

## 工作流程

```
Step 1: 选题导入    粘贴 YouTube 链接 → 自动解析视频信息
         ↓
Step 2: 字幕译制    Whisper 识别字幕 → DeepSeek 翻译中文 → 双语对齐
         ↓
Step 3: 配音合成    选择音色 / 克隆声音 → AI 生成中文配音
         ↓
Step 4: 合成导出    FFmpeg 合成（字幕 + 配音）→ 导出 1080p 成片
```

---

## 项目结构

```
app/
├── server.js              # Express 服务器 + API 路由 + SSE 进度推送
├── package.json           # 项目依赖
├── .env                   # 环境变量配置（real 模式）
├── lib/
│   ├── store.js           # 项目数据存储（JSON 文件）
│   └── pipeline.js        # 处理流水线（demo + real 模式）
├── public/
│   ├── index.html         # 前端 SPA 主页面
│   ├── css/
│   │   └── styles.css     # 样式文件
│   └── js/
│       └── app.js         # 前端交互逻辑
├── data/
│   └── projects.json      # 项目数据持久化
└── temp/                  # 临时文件（视频、音频中间产物）
```

---

## API 文档

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/projects` | 创建项目（传入 YouTube URL） |
| GET | `/api/projects` | 获取项目列表 |
| GET | `/api/projects/:id` | 获取项目详情 |
| PUT | `/api/projects/:id` | 更新项目（字幕编辑、参数修改） |
| DELETE | `/api/projects/:id` | 删除项目 |
| POST | `/api/projects/:id/analyze` | 解析视频（下载 + 元信息提取） |
| POST | `/api/projects/:id/transcribe` | 启动字幕识别 |
| POST | `/api/projects/:id/translate` | 启动字幕翻译 |
| PUT | `/api/projects/:id/subtitles` | 更新字幕内容（手动编辑） |
| POST | `/api/projects/:id/subtitles/:index/retranslate` | 重新翻译单句 |
| POST | `/api/projects/:id/dub` | 启动配音生成 |
| POST | `/api/projects/:id/render` | 启动视频合成 |
| GET | `/api/projects/:id/progress` | SSE 实时进度推送 |
| GET | `/api/projects/:id/export-subtitles?format=srt` | 导出字幕（SRT/VTT） |
| GET | `/api/voices` | 获取音色库 |

---

## 预设音色

| ID | 名称 | 适合场景 |
|----|------|---------|
| male-narrator | 沉稳男声 | 纪录片/访谈 |
| male-news | 新闻男声 | 新闻/科普 |
| male-warm | 温暖男声 | 生活/情感 |
| male-young | 青年男声 | 科技/游戏 |
| female-narrator | 知性女声 | 教育/文化 |
| female-news | 新闻女声 | 资讯/财经 |
| female-sweet | 甜美女声 | 娱乐/生活 |
| female-calm | 治愈女声 | 冥想/故事 |

---

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | HTML5 + CSS3 + Vanilla JS，响应式设计 |
| 后端 | Node.js + Express.js，REST API + SSE |
| 视频下载 | yt-dlp |
| 语音识别 | OpenAI Whisper（本地部署） |
| 翻译引擎 | DeepSeek API / OpenAI GPT |
| 文字转语音 | Edge-TTS（免费）/ Azure TTS（高质量） |
| 视频处理 | FFmpeg |
| 音频分离 | Demucs |
| 数据存储 | JSON 文件 |

---

## 二创原创度建议

1. 加入自己的观点和解读，在关键段落插入个人评论
2. 更换背景音乐，参考同类型优质账号的 BGM 选择
3. 裁剪冗余片段（长时间沉默、重复内容），保持节奏紧凑
4. 添加片头片尾和个人水印，提升账号辨识度

---

## License

MIT
