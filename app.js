const YT_SEARCH_ENDPOINT = 'https://www.googleapis.com/youtube/v3/search';

const elements = {
  apiKey: document.getElementById('apiKey'),
  keyword: document.getElementById('keyword'),
  maxResults: document.getElementById('maxResults'),
  searchBtn: document.getElementById('searchBtn'),
  status: document.getElementById('status'),
  results: document.getElementById('results'),
  detailPanel: document.getElementById('detailPanel'),
  videoMeta: document.getElementById('videoMeta'),
  loadSummaryBtn: document.getElementById('loadSummaryBtn'),
  summaryList: document.getElementById('summaryList'),
  commentInput: document.getElementById('commentInput'),
  saveCommentBtn: document.getElementById('saveCommentBtn'),
  clearCommentBtn: document.getElementById('clearCommentBtn'),
  openYoutube: document.getElementById('openYoutube'),
};

const state = {
  selectedVideo: null,
  searchResults: [],
};

init();

function init() {
  elements.apiKey.value = localStorage.getItem('yt_api_key') ?? '';
  elements.searchBtn.addEventListener('click', onSearch);
  elements.loadSummaryBtn.addEventListener('click', onBuildSummary);
  elements.saveCommentBtn.addEventListener('click', saveComment);
  elements.clearCommentBtn.addEventListener('click', clearComment);
}

async function onSearch() {
  const apiKey = elements.apiKey.value.trim();
  const keyword = elements.keyword.value.trim();
  const maxResults = clamp(Number(elements.maxResults.value), 1, 25);

  if (!apiKey || !keyword) {
    setStatus('API Keyとキーワードを入力してください。');
    return;
  }

  localStorage.setItem('yt_api_key', apiKey);
  setStatus('検索中...');
  elements.results.innerHTML = '';

  try {
    const url = new URL(YT_SEARCH_ENDPOINT);
    url.searchParams.set('part', 'snippet');
    url.searchParams.set('type', 'video');
    url.searchParams.set('maxResults', String(maxResults));
    url.searchParams.set('q', keyword);
    url.searchParams.set('key', apiKey);

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`YouTube APIエラー (${res.status})`);
    }

    const data = await res.json();
    state.searchResults = data.items ?? [];

    if (!state.searchResults.length) {
      setStatus('該当する動画が見つかりませんでした。');
      return;
    }

    setStatus(`${state.searchResults.length}件の動画を表示中`);
    renderResults(state.searchResults);
  } catch (error) {
    console.error(error);
    setStatus(`検索に失敗しました: ${error.message}`);
  }
}

function renderResults(items) {
  elements.results.innerHTML = '';
  for (const item of items) {
    const videoId = item.id.videoId;
    const snippet = item.snippet;
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = `
      <img src="${snippet.thumbnails.medium?.url ?? ''}" alt="${escapeHtml(snippet.title)}" />
      <div class="card-content">
        <h3>${escapeHtml(snippet.title)}</h3>
        <p>${escapeHtml(snippet.channelTitle)}</p>
        <button data-video-id="${videoId}">この動画を選択</button>
      </div>
    `;

    card.querySelector('button').addEventListener('click', () => selectVideo(item));
    elements.results.appendChild(card);
  }
}

function selectVideo(item) {
  state.selectedVideo = item;
  elements.detailPanel.hidden = false;

  const videoId = item.id.videoId;
  const snippet = item.snippet;

  elements.videoMeta.innerHTML = `
    <strong>${escapeHtml(snippet.title)}</strong><br/>
    チャンネル: ${escapeHtml(snippet.channelTitle)}<br/>
    公開日: ${new Date(snippet.publishedAt).toLocaleDateString('ja-JP')}<br/>
    動画ID: ${videoId}
  `;

  elements.openYoutube.href = `https://www.youtube.com/watch?v=${videoId}`;
  elements.summaryList.innerHTML = '';
  loadCommentToInput(videoId);
}

async function onBuildSummary() {
  if (!state.selectedVideo) {
    alert('先に動画を選択してください。');
    return;
  }

  const videoId = state.selectedVideo.id.videoId;
  elements.summaryList.innerHTML = '<li>字幕を取得中...</li>';

  try {
    const captions = await fetchCaptionTracks(videoId);
    if (!captions.length) {
      elements.summaryList.innerHTML = '<li>字幕が見つかりませんでした（非公開または未対応）。</li>';
      return;
    }

    const summary = buildTimestampSummary(captions, 6);
    renderSummary(summary, videoId);
  } catch (error) {
    console.error(error);
    elements.summaryList.innerHTML = `<li>要約生成に失敗: ${escapeHtml(error.message)}</li>`;
  }
}

async function fetchCaptionTracks(videoId) {
  const langFallbacks = ['ja', 'en'];

  for (const lang of langFallbacks) {
    const url = `https://www.youtube.com/api/timedtext?lang=${lang}&v=${videoId}`;
    const res = await fetch(url);
    if (!res.ok) continue;

    const text = await res.text();
    const captions = parseTimedTextXml(text);
    if (captions.length) {
      return captions;
    }
  }

  return [];
}

function parseTimedTextXml(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const nodes = [...doc.getElementsByTagName('text')];

  return nodes
    .map((node) => {
      const start = Number(node.getAttribute('start') ?? 0);
      const dur = Number(node.getAttribute('dur') ?? 0);
      const raw = node.textContent ?? '';
      const text = decodeHtml(raw).replace(/\s+/g, ' ').trim();
      return { start, dur, text };
    })
    .filter((s) => s.text.length > 0);
}

function buildTimestampSummary(captions, maxItems = 6) {
  if (!captions.length) return [];

  const duration = captions[captions.length - 1].start + captions[captions.length - 1].dur;
  const bucketSize = Math.max(60, Math.floor(duration / maxItems));
  const buckets = new Map();

  for (const cap of captions) {
    const bucketIndex = Math.floor(cap.start / bucketSize);
    const key = bucketIndex * bucketSize;
    if (!buckets.has(key)) {
      buckets.set(key, []);
    }
    buckets.get(key).push(cap.text);
  }

  const result = [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(0, maxItems)
    .map(([start, texts]) => {
      const merged = texts.join(' ');
      return {
        start,
        label: formatTime(start),
        summary: summarizeText(merged, 120),
      };
    });

  return result;
}

function renderSummary(summaryItems, videoId) {
  if (!summaryItems.length) {
    elements.summaryList.innerHTML = '<li>要約を作成できませんでした。</li>';
    return;
  }

  elements.summaryList.innerHTML = '';
  for (const item of summaryItems) {
    const li = document.createElement('li');
    const sec = Math.floor(item.start);
    li.innerHTML = `
      <span class="time">${item.label}</span>
      <a target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/watch?v=${videoId}&t=${sec}s">▶</a>
      <div>${escapeHtml(item.summary)}</div>
    `;
    elements.summaryList.appendChild(li);
  }
}

function saveComment() {
  if (!state.selectedVideo) {
    alert('先に動画を選択してください。');
    return;
  }
  const videoId = state.selectedVideo.id.videoId;
  const text = elements.commentInput.value.trim();
  localStorage.setItem(commentKey(videoId), text);
  alert('コメントを保存しました。');
}

function clearComment() {
  if (!state.selectedVideo) return;
  const videoId = state.selectedVideo.id.videoId;
  localStorage.removeItem(commentKey(videoId));
  elements.commentInput.value = '';
}

function loadCommentToInput(videoId) {
  elements.commentInput.value = localStorage.getItem(commentKey(videoId)) ?? '';
}

function commentKey(videoId) {
  return `yt_comment_${videoId}`;
}

function setStatus(message) {
  elements.status.textContent = message;
}

function summarizeText(text, limit = 120) {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const punctuation = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('.'), cut.lastIndexOf('!'));
  if (punctuation > 40) return `${cut.slice(0, punctuation + 1)}…`;
  return `${cut}…`;
}

function formatTime(sec) {
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function clamp(n, min, max) {
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function escapeHtml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function decodeHtml(str) {
  const txt = document.createElement('textarea');
  txt.innerHTML = str;
  return txt.value;
}
