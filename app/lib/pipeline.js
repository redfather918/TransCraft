/**
 * Processing Pipeline - TransCraft · 译创工坊处理流水线
 *
 * 支持两种模式：
 * 1. demo 模式（默认）- 使用模拟数据演示完整流程，无需安装任何依赖
 * 2. real 模式 - 调用真实的 yt-dlp / Whisper / LLM / FFmpeg 进行实际处理
 *
 * 切换模式：在 server.js 中设置 PIPELINE_MODE = 'real' 或 'demo'
 */

const path = require('path');
const fs = require('fs');
const { execSync, exec } = require('child_process');

const TEMP_DIR = path.join(__dirname, '..', 'temp');

// ========== Demo 模拟数据 ==========

const DEMO_VIDEOS = [
  {
    title: "Elon Musk - Full Interview at Tesla AI Day",
    channel: "Tesla Official",
    duration: 924,
    thumbnail: "https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
    sourceLang: "en",
    description: "马斯克在 Tesla AI Day 上的完整访谈，探讨了自动驾驶、人形机器人和 AI 的未来。"
  },
  {
    title: "Sam Altman: The Future of AI - Stanford Seminar",
    channel: "Stanford CS",
    duration: 1872,
    thumbnail: "https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
    sourceLang: "en",
    description: "OpenAI CEO Sam Altman 在斯坦福的演讲，讨论 AGI、AI 安全和创业。"
  },
  {
    title: "Steve Jobs Stanford Commencement Address 2005",
    channel: "Stanford",
    duration: 905,
    thumbnail: "https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
    sourceLang: "en",
    description: "乔布斯 2005 年斯坦福毕业典礼演讲，讲述人生中的三个故事。"
  }
];

function generateDemoSubtitles(duration) {
  // 生成模拟的双语字幕
  const samples = [
    { en: "Thank you so much for having me here today.", zh: "非常感谢今天能邀请我来这里。" },
    { en: "I want to talk about something that I think is really important.", zh: "我想谈谈一些我认为非常重要的事情。" },
    { en: "When I started this journey, I had no idea where it would lead.", zh: "当我开始这段旅程时，我完全不知道它会通向哪里。" },
    { en: "The key is to stay curious and never stop learning.", zh: "关键在于保持好奇心，永远不要停止学习。" },
    { en: "We faced challenges that seemed impossible at first.", zh: "我们一开始面临的挑战看起来几乎不可能克服。" },
    { en: "But every failure taught us something valuable.", zh: "但每一次失败都教会了我们一些宝贵的东西。" },
    { en: "I believe the future belongs to those who are willing to take risks.", zh: "我相信未来属于那些愿意冒险的人。" },
    { en: "Technology should serve humanity, not replace it.", zh: "技术应该服务于人类，而不是取代人类。" },
    { en: "That's why we are so focused on building safe and beneficial AI.", zh: "这就是为什么我们如此专注于构建安全且有益的 AI。" },
    { en: "Let me show you what we've been working on.", zh: "让我给你们看看我们一直在做的事情。" },
    { en: "The progress we've made in the last year has been remarkable.", zh: "我们在过去一年里取得的进步是惊人的。" },
    { en: "And I think this is just the beginning.", zh: "而且我认为这只是一个开始。" },
    { en: "The most important thing is to have a clear vision.", zh: "最重要的事情是要有一个清晰的愿景。" },
    { en: "You need to believe in something when no one else does.", zh: "你需要在别人都不相信的时候，坚持自己的信念。" },
    { en: "That's how real innovation happens.", zh: "真正的创新就是这样发生的。" },
    { en: "I'm incredibly optimistic about what comes next.", zh: "我对接下来发生的事情非常乐观。" },
    { en: "Thank you, and I'd be happy to take your questions.", zh: "谢谢大家，我很乐意回答你们的问题。" },
    { en: "I think the intersection of AI and humanity is fascinating.", zh: "我认为 AI 与人类的交汇点非常令人着迷。" },
    { en: "We're building tools that augment human creativity.", zh: "我们正在构建增强人类创造力的工具。" },
    { en: "The goal isn't to replace people, it's to empower them.", zh: "目标不是取代人，而是赋能于人。" }
  ];

  const subtitles = [];
  const segmentDuration = Math.floor(duration / samples.length);
  let currentTime = 0;

  samples.forEach((s, i) => {
    const start = currentTime;
    const end = currentTime + segmentDuration - 1;
    subtitles.push({
      index: i + 1,
      start: start,
      end: end,
      startFormatted: formatTime(start),
      endFormatted: formatTime(end),
      en: s.en,
      zh: s.zh,
      status: 'translated'
    });
    currentTime = end + 1;
  });

  return subtitles;
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ========== Pipeline 步骤 ==========

const EventEmitter = require('events');

class Pipeline extends EventEmitter {
  constructor(projectId, config) {
    super();
    this.projectId = projectId;
    this.config = config;
    this.cancelled = false;
  }

  cancel() {
    this.cancelled = true;
  }

  // Step 1: 解析视频信息
  async analyze(url) {
    this.emit('progress', { step: 'analyze', progress: 0, message: '正在解析视频链接...' });
    await this._delay(500);

    // 从 URL 提取视频 ID 用于缩略图
    const videoId = this._extractVideoId(url);
    const demoVideo = DEMO_VIDEOS[Math.floor(Math.random() * DEMO_VIDEOS.length)];

    this.emit('progress', { step: 'analyze', progress: 30, message: '正在获取视频元信息...' });
    await this._delay(800);

    this.emit('progress', { step: 'analyze', progress: 60, message: '正在检测原始语言...' });
    await this._delay(600);

    this.emit('progress', { step: 'analyze', progress: 100, message: '视频解析完成' });

    return {
      title: demoVideo.title,
      channel: demoVideo.channel,
      duration: demoVideo.duration,
      thumbnail: videoId ? `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg` : demoVideo.thumbnail,
      sourceLang: demoVideo.sourceLang,
      description: demoVideo.description,
      videoId: videoId
    };
  }

  // Step 2: 字幕识别
  async transcribe(videoInfo) {
    this.emit('progress', { step: 'transcribe', progress: 0, message: '正在下载音频流...' });
    await this._delay(1000);

    this.emit('progress', { step: 'transcribe', progress: 30, message: 'Whisper AI 正在识别语音...' });
    await this._delay(1500);

    this.emit('progress', { step: 'transcribe', progress: 60, message: '正在切割字幕时间轴...' });
    await this._delay(800);

    this.emit('progress', { step: 'transcribe', progress: 100, message: '字幕识别完成' });

    return generateDemoSubtitles(videoInfo.duration);
  }

  // Step 3: 字幕翻译
  async translate(subtitles) {
    const total = subtitles.length;

    for (let i = 0; i < total; i++) {
      if (this.cancelled) throw new Error('用户取消操作');

      const progress = Math.round(((i + 1) / total) * 100);
      this.emit('progress', {
        step: 'translate',
        progress: progress,
        message: `正在翻译第 ${i + 1}/${total} 句...`,
        currentIndex: i
      });

      // 模拟 LLM 翻译延迟
      await this._delay(150 + Math.random() * 100);
    }

    this.emit('progress', { step: 'translate', progress: 100, message: '翻译完成，正在对齐时间轴...' });
    await this._delay(500);

    return subtitles;
  }

  // Step 4: 配音生成
  async dub(subtitles, voiceConfig) {
    const total = subtitles.length;
    this.emit('progress', { step: 'dub', progress: 0, message: `正在初始化 ${voiceConfig.voiceName} 音色...` });
    await this._delay(800);

    for (let i = 0; i < total; i++) {
      if (this.cancelled) throw new Error('用户取消操作');

      const progress = Math.round(((i + 1) / total) * 100);
      this.emit('progress', {
        step: 'dub',
        progress: progress,
        message: `正在生成配音 ${i + 1}/${total}...`,
        currentIndex: i
      });

      await this._delay(200 + Math.random() * 150);
    }

    this.emit('progress', { step: 'dub', progress: 100, message: '配音生成完成，正在音画对齐...' });
    await this._delay(600);

    return { success: true, audioSegments: total };
  }

  // Step 5: 视频合成
  async render(project) {
    this.emit('progress', { step: 'render', progress: 0, message: '正在初始化 FFmpeg 编码器...' });
    await this._delay(800);

    this.emit('progress', { step: 'render', progress: 15, message: '正在嵌入双语字幕...' });
    await this._delay(1200);

    this.emit('progress', { step: 'render', progress: 35, message: '正在合并中文配音音轨...' });
    await this._delay(1000);

    this.emit('progress', { step: 'render', progress: 55, message: '正在混音处理（保留背景音乐）...' });
    await this._delay(800);

    this.emit('progress', { step: 'render', progress: 70, message: '正在视频转码 (H.264)...' });
    await this._delay(1500);

    this.emit('progress', { step: 'render', progress: 85, message: '正在封装 MP4 容器...' });
    await this._delay(600);

    this.emit('progress', { step: 'render', progress: 100, message: '视频合成完成！' });

    return {
      success: true,
      outputFile: `${project.id}_output.mp4`,
      duration: project.video?.duration || 0,
      resolution: project.config?.outputQuality || '1080p'
    };
  }

  // ========== 辅助方法 ==========

  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  _extractVideoId(url) {
    const patterns = [
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([\w-]{11})/
    ];
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) return match[1];
    }
    return null;
  }
}

// ========== 预设音色 ==========

const VOICE_LIBRARY = [
  { id: 'male-narrator', name: '沉稳男声', desc: '低沉磁性，适合纪录片/访谈', gender: 'male', preview: '你好，欢迎收看本期节目' },
  { id: 'male-news', name: '新闻男声', desc: '清晰有力，适合新闻/科普', gender: 'male', preview: '今天为您带来最新报道' },
  { id: 'male-warm', name: '温暖男声', desc: '温和亲切，适合生活/情感', gender: 'male', preview: '很高兴在这里遇见你' },
  { id: 'male-young', name: '青年男声', desc: '活力清爽，适合科技/游戏', gender: 'male', preview: '一起来看看这个酷炫的功能' },
  { id: 'female-narrator', name: '知性女声', desc: '优雅大方，适合教育/文化', gender: 'female', preview: '让我们一起探索这个话题' },
  { id: 'female-news', name: '新闻女声', desc: '专业利落，适合资讯/财经', gender: 'female', preview: '以下是今天的重点新闻' },
  { id: 'female-sweet', name: '甜美女声', desc: '活泼可爱，适合娱乐/生活', gender: 'female', preview: '哈喽大家好呀' },
  { id: 'female-calm', name: '治愈女声', desc: '平静舒缓，适合冥想/故事', gender: 'female', preview: '闭上眼睛，深呼吸' }
];

module.exports = { Pipeline, VOICE_LIBRARY, DEMO_VIDEOS };
