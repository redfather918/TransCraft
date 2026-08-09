/**
 * TransCraft · 译创工坊 - 前端逻辑
 */

// ===== 全局状态 =====
let currentProject = null;
let currentStep = 1;
let selectedVoiceId = 'male-narrator';
let eventSource = null;

// ===== API 辅助 =====
async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}

// ===== Toast 通知 =====
function toast(message, type = '') {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = 'toast ' + type;
  setTimeout(() => el.classList.add('hidden'), 3000);
}

// ===== 视图切换 =====
function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById('view-' + name).classList.add('active');
  window.scrollTo(0, 0);
}

function goHome() {
  if (eventSource) { eventSource.close(); eventSource = null; }
  showView('home');
  loadProjects();
}

// ===== 项目管理 =====

async function createProject() {
  const urlInput = document.getElementById('url-input');
  const url = urlInput.value.trim();
  if (!url) { toast('请输入 YouTube 视频链接', 'error'); return; }

  if (!url.match(/youtube\.com|youtu\.be/)) {
    toast('请输入有效的 YouTube 链接', 'error');
    return;
  }

  try {
    const project = await api('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ url })
    });
    currentProject = project;
    showView('workspace');
    goToStep(1);
    analyzeVideo(project.id);
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function loadProjects() {
  try {
    const projects = await api('/api/projects');
    const list = document.getElementById('project-list');
    const countEl = document.getElementById('project-count');

    if (projects.length === 0) {
      list.innerHTML = '<div class="empty-state"><div class="empty-icon">📂</div><p>还没有项目，从上方粘贴链接开始吧</p></div>';
      countEl.textContent = '';
      return;
    }

    countEl.textContent = `共 ${projects.length} 个`;
    list.innerHTML = projects.map(p => {
      const statusText = getStatusText(p.status);
      const duration = p.video ? formatDuration(p.video.duration) : '--';
      const thumb = p.video && p.video.thumbnail
        ? `<img src="${p.video.thumbnail}" alt="" onerror="this.style.display='none'">`
        : '🎬';
      return `
        <div class="project-card" onclick="openProject('${p.id}')">
          <div class="project-thumb">${thumb}
            <span class="project-status-badge status-${p.status}">${statusText}</span>
            <button class="project-delete" onclick="event.stopPropagation();deleteProject('${p.id}')" title="删除">✕</button>
          </div>
          <div class="project-info">
            <div class="project-title">${p.video ? p.video.title : '未解析'}</div>
            <div class="project-meta">
              <span>⏱ ${duration}</span>
              <span>📅 ${new Date(p.createdAt).toLocaleDateString('zh-CN')}</span>
            </div>
          </div>
        </div>`;
    }).join('');
  } catch (err) {
    toast('加载项目列表失败', 'error');
  }
}

async function openProject(id) {
  try {
    const project = await api('/api/projects/' + id);
    currentProject = project;
    showView('workspace');
    if (project.currentStep >= 1) goToStep(project.currentStep);
    else goToStep(1);

    if (project.video) renderVideoInfo(project.video);
    if (project.subtitles) renderSubtitles(project.subtitles);
    if (project.status === 'dubbed' || project.status === 'completed') {
      document.getElementById('dubbing-result').classList.remove('hidden');
    }
    if (project.status === 'completed') {
      document.getElementById('render-result').classList.remove('hidden');
      renderResultInfo(project);
    }
    if (project.config) {
      selectedVoiceId = project.config.voiceId || 'male-narrator';
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function deleteProject(id) {
  if (!confirm('确认删除此项目？')) return;
  try {
    await api('/api/projects/' + id, { method: 'DELETE' });
    toast('项目已删除', 'success');
    loadProjects();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function getStatusText(status) {
  const map = {
    created: '待处理', analyzing: '解析中', analyzed: '已解析',
    transcribing: '识别中', transcribed: '已识别',
    translating: '翻译中', translated: '已翻译',
    dubbing: '配音中', dubbed: '已配音',
    rendering: '合成中', completed: '已完成', error: '错误'
  };
  return map[status] || status;
}

function formatDuration(sec) {
  if (!sec) return '--';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// ===== 步骤导航 =====

function goToStep(step) {
  currentStep = step;
  document.querySelectorAll('.step-content').forEach(s => s.classList.remove('active'));
  document.getElementById('step-' + step).classList.add('active');

  // 更新步骤导航状态
  for (let i = 1; i <= 4; i++) {
    const navItem = document.getElementById('step-nav-' + i);
    navItem.classList.remove('active', 'completed');
    if (i < step) navItem.classList.add('completed');
    else if (i === step) navItem.classList.add('active');
  }
  for (let i = 1; i <= 3; i++) {
    const connector = document.getElementById('connector-' + i);
    connector.classList.toggle('active', i < step);
  }

  // 特殊处理
  if (step === 3) loadVoices();
  if (step === 4) renderSummary();

  window.scrollTo(0, 0);
}

// ===== SSE 进度监听 =====

function listenProgress(projectId) {
  if (eventSource) eventSource.close();
  eventSource = new EventSource('/api/projects/' + projectId + '/progress');
  eventSource.onmessage = function(e) {
    const data = JSON.parse(e.data);
    if (data.type === 'connected') return;

    const barArea = document.getElementById('progress-bar-area');
    barArea.classList.remove('hidden');

    if (data.progress !== undefined) {
      document.getElementById('progress-bar-fill').style.width = data.progress + '%';
      document.getElementById('progress-percent').textContent = data.progress + '%';
    }
    if (data.message) {
      document.getElementById('progress-message').textContent = data.message;
    }
    if (data.done) {
      setTimeout(() => barArea.classList.add('hidden'), 1500);
    }
    if (data.error) {
      toast(data.error, 'error');
      barArea.classList.add('hidden');
    }
  };
}

// ===== Step 1: 解析视频 =====

async function analyzeVideo(projectId) {
  listenProgress(projectId);
  try {
    const project = await api('/api/projects/' + projectId + '/analyze', { method: 'POST' });
    currentProject = project;
    renderVideoInfo(project.video);
    toast('视频解析完成', 'success');
  } catch (err) {
    document.querySelector('.video-info-loading').innerHTML = `<p style="color:var(--danger)">${err.message}</p>`;
    toast(err.message, 'error');
  }
}

function renderVideoInfo(video) {
  const card = document.getElementById('video-info-card');
  const duration = formatDuration(video.duration);
  const thumbUrl = video.thumbnail || '';
  card.innerHTML = `
    <div class="video-info-content">
      <div class="video-thumbnail">
        ${thumbUrl ? `<img src="${thumbUrl}" alt="thumbnail" onerror="this.parentElement.innerHTML='<div class=\\'video-play-overlay\\'>▶</div>'">` : '<div class="video-play-overlay">▶</div>'}
      </div>
      <div class="video-meta">
        <h3>${video.title}</h3>
        <div class="video-meta-row">
          <span>📺 ${video.channel}</span>
          <span>⏱ ${duration}</span>
          <span>🌐 <span class="lang-badge">${video.sourceLang?.toUpperCase() || 'EN'}</span></span>
        </div>
        ${video.description ? `<div class="video-meta-desc">${video.description}</div>` : ''}
      </div>
    </div>`;
}

// ===== Step 2: 字幕识别与翻译 =====

async function startTranscribe() {
  if (!currentProject) return;

  // 更新配置
  const subtitleStyle = document.querySelector('input[name="subtitleStyle"]:checked').value;
  const enableDubbing = document.querySelector('input[name="enableDubbing"]:checked').value === 'true';
  const outputQuality = document.getElementById('outputQuality').value;

  currentProject = await api('/api/projects/' + currentProject.id, {
    method: 'PUT',
    body: JSON.stringify({
      config: { ...currentProject.config, subtitleStyle, enableDubbing, outputQuality }
    })
  });

  goToStep(2);
  listenProgress(currentProject.id);

  try {
    // Step 2a: 字幕识别
    toast('正在识别字幕...', '');
    let project = await api('/api/projects/' + currentProject.id + '/transcribe', { method: 'POST' });
    currentProject = project;
    renderSubtitles(project.subtitles);
    renderVideoPlayer(project.video);
    toast('字幕识别完成，开始翻译...', '');

    // Step 2b: 字幕翻译
    project = await api('/api/projects/' + currentProject.id + '/translate', { method: 'POST' });
    currentProject = project;
    renderSubtitles(project.subtitles);
    toast('翻译完成！', 'success');

    setTimeout(() => {
      document.getElementById('progress-bar-area').classList.add('hidden');
    }, 1000);
  } catch (err) {
    toast(err.message, 'error');
    document.getElementById('progress-bar-area').classList.add('hidden');
  }
}

function renderVideoPlayer(video) {
  const player = document.getElementById('video-player');
  if (video.videoId) {
    player.innerHTML = `<iframe src="https://www.youtube.com/embed/${video.videoId}" allowfullscreen></iframe>`;
  } else {
    player.innerHTML = '<div class="video-placeholder"><div class="vp-icon">▶</div><p>视频预览</p></div>';
  }
}

function renderSubtitles(subtitles) {
  const tbody = document.getElementById('subtitle-tbody');
  tbody.innerHTML = subtitles.map((s, i) => `
    <tr data-index="${i}" onclick="selectSubtitle(${i})">
      <td class="col-time"><span class="time-text">${s.startFormatted}</span></td>
      <td class="col-en"><span class="en-text">${s.en}</span></td>
      <td class="col-zh"><span class="zh-text" id="zh-${i}">${s.zh}</span></td>
      <td class="col-action">
        <button class="action-btn" onclick="event.stopPropagation();editSubtitle(${i})" title="编辑">✏️</button>
        <button class="action-btn" onclick="event.stopPropagation();retranslateSubtitle(${i})" title="重新翻译">🔄</button>
      </td>
    </tr>
  `).join('');

  document.getElementById('subtitle-count').textContent = `共 ${subtitles.length} 条字幕`;
}

function selectSubtitle(index) {
  document.querySelectorAll('.subtitle-table tr').forEach(tr => tr.classList.remove('active'));
  const row = document.querySelector(`tr[data-index="${index}"]`);
  if (row) row.classList.add('active');

  // 更新预览
  const sub = currentProject.subtitles[index];
  if (sub) {
    document.querySelector('.sp-en').textContent = sub.en;
    document.querySelector('.sp-zh').textContent = sub.zh;
  }
}

function editSubtitle(index) {
  const zhSpan = document.getElementById('zh-' + index);
  if (!zhSpan) return;
  const current = zhSpan.textContent;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'zh-edit';
  input.value = current;
  zhSpan.replaceWith(input);
  input.focus();
  input.select();

  async function save() {
    const newText = input.value.trim();
    const span = document.createElement('span');
    span.className = 'zh-text';
    span.id = 'zh-' + index;
    span.textContent = newText || current;
    input.replaceWith(span);

    if (newText && newText !== current) {
      currentProject.subtitles[index].zh = newText;
      await api('/api/projects/' + currentProject.id + '/subtitles', {
        method: 'PUT',
        body: JSON.stringify({ subtitles: currentProject.subtitles })
      });
      toast('字幕已保存', 'success');
    }
  }

  input.addEventListener('blur', save);
  input.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
    if (e.key === 'Escape') { input.value = current; input.blur(); }
  });
}

async function retranslateSubtitle(index) {
  toast('正在重新翻译...', '');
  try {
    const result = await api(`/api/projects/${currentProject.id}/subtitles/${index}/retranslate`, { method: 'POST' });
    currentProject.subtitles[index] = result.subtitle;
    const span = document.getElementById('zh-' + index);
    if (span) span.textContent = result.subtitle.zh;
    toast('重新翻译完成', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function exportSubtitles(format) {
  if (!currentProject || !currentProject.subtitles) {
    toast('暂无字幕数据', 'error');
    return;
  }
  window.open(`/api/projects/${currentProject.id}/export-subtitles?format=${format}`, '_blank');
}

// ===== Step 3: 配音 =====

async function loadVoices() {
  try {
    const voices = await api('/api/voices');
    const grid = document.getElementById('voice-grid');
    grid.innerHTML = voices.map(v => `
      <div class="voice-card ${v.id === selectedVoiceId ? 'selected' : ''}" data-id="${v.id}" onclick="selectVoice('${v.id}')">
        <div class="voice-icon">${v.gender === 'male' ? '👨' : '👩'}</div>
        <div class="voice-name">${v.name}</div>
        <div class="voice-desc">${v.desc}</div>
        <button class="voice-preview-btn" onclick="event.stopPropagation();previewVoice('${v.preview}')">
          🔊 试听
        </button>
      </div>
    `).join('');
  } catch (err) {
    toast('加载音色失败', 'error');
  }
}

function selectVoice(id) {
  selectedVoiceId = id;
  document.querySelectorAll('.voice-card').forEach(c => c.classList.remove('selected'));
  document.querySelector(`.voice-card[data-id="${id}"]`).classList.add('selected');
}

function previewVoice(text) {
  if ('speechSynthesis' in window) {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = parseFloat(document.getElementById('dubSpeed').value);
    speechSynthesis.speak(utterance);
    toast('正在试听...', '');
  } else {
    toast('浏览器不支持语音合成', 'error');
  }
}

async function startDubbing() {
  if (!currentProject || !currentProject.subtitles) {
    toast('请先完成字幕译制', 'error');
    return;
  }

  // 检查是否启用配音
  if (currentProject.config && currentProject.config.enableDubbing === false) {
    toast('当前项目未启用配音，跳到下一步', '');
    goToStep(4);
    return;
  }

  const voices = await api('/api/voices');
  const voice = voices.find(v => v.id === selectedVoiceId) || voices[0];

  listenProgress(currentProject.id);
  document.getElementById('dubbing-result').classList.add('hidden');

  try {
    const project = await api('/api/projects/' + currentProject.id + '/dub', {
      method: 'POST',
      body: JSON.stringify({
        voiceConfig: {
          voiceId: selectedVoiceId,
          voiceName: voice.name
        }
      })
    });
    currentProject = project;
    document.getElementById('dubbing-info').textContent =
      `已使用「${voice.name}」生成 ${project.dubbing?.audioSegments || 0} 段中文配音`;
    document.getElementById('dubbing-result').classList.remove('hidden');
    toast('配音生成完成！', 'success');

    setTimeout(() => {
      document.getElementById('progress-bar-area').classList.add('hidden');
    }, 1000);
  } catch (err) {
    toast(err.message, 'error');
    document.getElementById('progress-bar-area').classList.add('hidden');
  }
}

// ===== Step 4: 合成导出 =====

function renderSummary() {
  const p = currentProject;
  if (!p) return;
  const summary = document.getElementById('render-summary');
  const voiceName = (() => {
    const voices = document.querySelectorAll('.voice-card');
    for (const v of voices) {
      if (v.dataset.id === selectedVoiceId) return v.querySelector('.voice-name').textContent;
    }
    return '默认音色';
  })();

  summary.innerHTML = `
    <div class="render-summary-row"><span>视频标题</span><span>${p.video?.title || '--'}</span></div>
    <div class="render-summary-row"><span>视频时长</span><span>${formatDuration(p.video?.duration || 0)}</span></div>
    <div class="render-summary-row"><span>字幕数量</span><span>${p.subtitles?.length || 0} 条</span></div>
    <div class="render-summary-row"><span>字幕模式</span><span>${p.config?.subtitleStyle === 'bilingual' ? '中英双语' : p.config?.subtitleStyle === 'zh-only' ? '仅中文' : '仅英文'}</span></div>
    <div class="render-summary-row"><span>配音音色</span><span>${p.config?.enableDubbing === false ? '未启用' : voiceName}</span></div>
    <div class="render-summary-row"><span>输出画质</span><span>${p.config?.outputQuality || '1080p'}</span></div>
  `;
}

async function startRender() {
  if (!currentProject) return;

  const btn = document.getElementById('render-btn');
  btn.disabled = true;
  btn.innerHTML = '<span>合成中...</span>';

  listenProgress(currentProject.id);
  document.getElementById('render-result').classList.add('hidden');

  try {
    const project = await api('/api/projects/' + currentProject.id + '/render', { method: 'POST' });
    currentProject = project;
    renderResultInfo(project);
    document.getElementById('render-result').classList.remove('hidden');
    toast('视频合成完成！', 'success');

    setTimeout(() => {
      document.getElementById('progress-bar-area').classList.add('hidden');
    }, 1500);
  } catch (err) {
    toast(err.message, 'error');
    document.getElementById('progress-bar-area').classList.add('hidden');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<span>🎬 开始合成视频</span>';
  }
}

function renderResultInfo(project) {
  const info = document.getElementById('render-info');
  if (project.output) {
    info.textContent = `输出文件: ${project.output.outputFile} | 分辨率: ${project.output.resolution} | 时长: ${formatDuration(project.output.duration)}`;
  }
}

function downloadVideo() {
  toast('成片已生成，正在准备下载...', 'success');
  // 在实际部署中，这里会触发文件下载
  // demo 模式下提示用户
  setTimeout(() => {
    toast('Demo 模式：实际部署后将提供成片下载', '');
  }, 1500);
}

// ===== 初始化 =====
document.addEventListener('DOMContentLoaded', () => {
  loadProjects();
  // 回车键提交
  document.getElementById('url-input').focus();
});
