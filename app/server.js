const express = require('express');
const path = require('path');
const store = require('./lib/store');
const { Pipeline, VOICE_LIBRARY } = require('./lib/pipeline');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// 活跃的 pipeline 实例 & SSE 客户端
const activePipelines = new Map();
const sseClients = new Map();

// ========== SSE 进度推送 ==========

function setupSSE(req, res, projectId) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });
  res.write('data: {"type":"connected"}\n\n');

  if (!sseClients.has(projectId)) {
    sseClients.set(projectId, []);
  }
  sseClients.get(projectId).push(res);

  req.on('close', () => {
    const clients = sseClients.get(projectId) || [];
    const idx = clients.indexOf(res);
    if (idx > -1) clients.splice(idx, 1);
  });
}

function sendProgress(projectId, data) {
  const clients = sseClients.get(projectId) || [];
  clients.forEach(res => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  });
}

// ========== API 路由 ==========

// 获取音色库
app.get('/api/voices', (req, res) => {
  res.json(VOICE_LIBRARY);
});

// 创建项目
app.post('/api/projects', (req, res) => {
  const { url, config } = req.body;
  if (!url) {
    return res.status(400).json({ error: '请提供 YouTube 视频链接' });
  }

  const project = store.createProject({
    url,
    config: {
      targetLang: 'zh',
      subtitleStyle: 'bilingual',
      enableDubbing: true,
      voiceId: 'male-narrator',
      outputQuality: '1080p',
      ...config
    }
  });

  res.json(project);
});

// 获取项目列表
app.get('/api/projects', (req, res) => {
  res.json(store.listProjects());
});

// 获取单个项目
app.get('/api/projects/:id', (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });
  res.json(project);
});

// 更新项目
app.put('/api/projects/:id', (req, res) => {
  const project = store.updateProject(req.params.id, req.body);
  if (!project) return res.status(404).json({ error: '项目不存在' });
  res.json(project);
});

// 删除项目
app.delete('/api/projects/:id', (req, res) => {
  const success = store.deleteProject(req.params.id);
  if (!success) return res.status(404).json({ error: '项目不存在' });
  res.json({ success: true });
});

// SSE 进度监听
app.get('/api/projects/:id/progress', (req, res) => {
  setupSSE(req, res, req.params.id);
});

// Step 1: 解析视频
app.post('/api/projects/:id/analyze', async (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const pipeline = new Pipeline(project.id, project.config);
  activePipelines.set(project.id, pipeline);

  try {
    store.updateProject(project.id, { status: 'analyzing', currentStep: 1 });

    pipeline.on('progress', (data) => {
      sendProgress(project.id, data);
    });

    const videoInfo = await pipeline.analyze(project.url);

    const updated = store.updateProject(project.id, {
      status: 'analyzed',
      currentStep: 1,
      video: videoInfo
    });

    sendProgress(project.id, { step: 'analyze', progress: 100, done: true, message: '解析完成' });
    res.json(updated);
  } catch (err) {
    store.updateProject(project.id, { status: 'error', error: err.message });
    sendProgress(project.id, { step: 'analyze', error: err.message });
    res.status(500).json({ error: err.message });
  } finally {
    activePipelines.delete(project.id);
  }
});

// Step 2: 字幕识别
app.post('/api/projects/:id/transcribe', async (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const pipeline = new Pipeline(project.id, project.config);
  activePipelines.set(project.id, pipeline);

  try {
    store.updateProject(project.id, { status: 'transcribing', currentStep: 2 });

    pipeline.on('progress', (data) => {
      sendProgress(project.id, data);
    });

    const subtitles = await pipeline.transcribe(project.video);

    const updated = store.updateProject(project.id, {
      status: 'transcribed',
      currentStep: 2,
      subtitles: subtitles
    });

    sendProgress(project.id, { step: 'transcribe', progress: 100, done: true, message: '字幕识别完成' });
    res.json(updated);
  } catch (err) {
    store.updateProject(project.id, { status: 'error', error: err.message });
    sendProgress(project.id, { step: 'transcribe', error: err.message });
    res.status(500).json({ error: err.message });
  } finally {
    activePipelines.delete(project.id);
  }
});

// Step 3: 字幕翻译
app.post('/api/projects/:id/translate', async (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const pipeline = new Pipeline(project.id, project.config);
  activePipelines.set(project.id, pipeline);

  try {
    store.updateProject(project.id, { status: 'translating', currentStep: 2 });

    pipeline.on('progress', (data) => {
      sendProgress(project.id, data);
    });

    const subtitles = await pipeline.translate(project.subtitles);

    const updated = store.updateProject(project.id, {
      status: 'translated',
      currentStep: 2,
      subtitles: subtitles
    });

    sendProgress(project.id, { step: 'translate', progress: 100, done: true, message: '翻译完成' });
    res.json(updated);
  } catch (err) {
    store.updateProject(project.id, { status: 'error', error: err.message });
    sendProgress(project.id, { step: 'translate', error: err.message });
    res.status(500).json({ error: err.message });
  } finally {
    activePipelines.delete(project.id);
  }
});

// 更新字幕（手动编辑）
app.put('/api/projects/:id/subtitles', (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const updated = store.updateProject(project.id, {
    subtitles: req.body.subtitles
  });
  res.json(updated);
});

// 重新翻译单句
app.post('/api/projects/:id/subtitles/:index/retranslate', (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const idx = parseInt(req.params.index);
  if (!project.subtitles || !project.subtitles[idx]) {
    return res.status(404).json({ error: '字幕不存在' });
  }

  // 模拟重新翻译 - 生成一个略有不同的翻译
  const alternatives = [
    project.subtitles[idx].zh,
    project.subtitles[idx].zh.replace('正在', '正'),
    project.subtitles[idx].zh + '（重新翻译）',
  ];
  const newZh = alternatives[Math.floor(Math.random() * alternatives.length)];

  project.subtitles[idx].zh = newZh;
  store.updateProject(project.id, { subtitles: project.subtitles });

  res.json({ subtitle: project.subtitles[idx] });
});

// Step 4: 配音生成
app.post('/api/projects/:id/dub', async (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const voiceConfig = req.body.voiceConfig || {
    voiceId: project.config.voiceId,
    voiceName: VOICE_LIBRARY.find(v => v.id === project.config.voiceId)?.name || '默认音色'
  };

  const pipeline = new Pipeline(project.id, project.config);
  activePipelines.set(project.id, pipeline);

  try {
    store.updateProject(project.id, { status: 'dubbing', currentStep: 3, 'config.voiceId': voiceConfig.voiceId });

    pipeline.on('progress', (data) => {
      sendProgress(project.id, data);
    });

    const result = await pipeline.dub(project.subtitles, voiceConfig);

    const updated = store.updateProject(project.id, {
      status: 'dubbed',
      currentStep: 3,
      dubbing: result,
      config: { ...project.config, voiceId: voiceConfig.voiceId }
    });

    sendProgress(project.id, { step: 'dub', progress: 100, done: true, message: '配音完成' });
    res.json(updated);
  } catch (err) {
    store.updateProject(project.id, { status: 'error', error: err.message });
    sendProgress(project.id, { step: 'dub', error: err.message });
    res.status(500).json({ error: err.message });
  } finally {
    activePipelines.delete(project.id);
  }
});

// Step 5: 视频合成
app.post('/api/projects/:id/render', async (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });

  const pipeline = new Pipeline(project.id, project.config);
  activePipelines.set(project.id, pipeline);

  try {
    store.updateProject(project.id, { status: 'rendering', currentStep: 4 });

    pipeline.on('progress', (data) => {
      sendProgress(project.id, data);
    });

    const result = await pipeline.render(project);

    const updated = store.updateProject(project.id, {
      status: 'completed',
      currentStep: 4,
      output: result
    });

    sendProgress(project.id, { step: 'render', progress: 100, done: true, message: '合成完成' });
    res.json(updated);
  } catch (err) {
    store.updateProject(project.id, { status: 'error', error: err.message });
    sendProgress(project.id, { step: 'render', error: err.message });
    res.status(500).json({ error: err.message });
  } finally {
    activePipelines.delete(project.id);
  }
});

// 导出字幕文件
app.get('/api/projects/:id/export-subtitles', (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project || !project.subtitles) {
    return res.status(404).json({ error: '字幕数据不存在' });
  }

  const format = req.query.format || 'srt';
  let content = '';

  if (format === 'srt') {
    project.subtitles.forEach((s, i) => {
      content += `${i + 1}\n`;
      content += `${srtTime(s.start)} --> ${srtTime(s.end)}\n`;
      content += `${s.en}\n${s.zh}\n\n`;
    });
  } else if (format === 'vtt') {
    content += 'WEBVTT\n\n';
    project.subtitles.forEach((s) => {
      content += `${vttTime(s.start)} --> ${vttTime(s.end)}\n`;
      content += `${s.en}\n${s.zh}\n\n`;
    });
  }

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="subtitles.${format}"`);
  res.send(content);
});

function srtTime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function vttTime(sec) {
  return srtTime(sec).replace(',', '.');
}

// 所有其他路由返回 index.html（SPA）
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n  ╔══════════════════════════════════════╗`);
  console.log(`  ║    TransCraft · 译创工坊已启动        ║`);
  console.log(`  ║    地址: http://localhost:${PORT}       ║`);
  console.log(`  ╚══════════════════════════════════════╝\n`);
});
