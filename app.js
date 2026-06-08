const API_BASE = 'https://www.googleapis.com/youtube/v3';
const STORAGE_KEY = 'yt_dashboard_api_key';

const apiKeyInput = document.getElementById('apiKey');
const channelUrlInput = document.getElementById('channelUrl');
const searchBtn = document.getElementById('searchBtn');
const statusEl = document.getElementById('status');
const resultEl = document.getElementById('result');

const channelThumbnail = document.getElementById('channelThumbnail');
const channelTitle = document.getElementById('channelTitle');
const channelDescription = document.getElementById('channelDescription');
const viewCountEl = document.getElementById('viewCount');
const subscriberCountEl = document.getElementById('subscriberCount');
const videoCountEl = document.getElementById('videoCount');
const topVideosEl = document.getElementById('topVideos');

// Restore saved API key
const savedKey = localStorage.getItem(STORAGE_KEY);
if (savedKey) {
  apiKeyInput.value = savedKey;
}
apiKeyInput.addEventListener('change', () => {
  localStorage.setItem(STORAGE_KEY, apiKeyInput.value.trim());
});

searchBtn.addEventListener('click', handleSearch);
channelUrlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleSearch();
});

async function handleSearch() {
  const apiKey = apiKeyInput.value.trim();
  const rawUrl = channelUrlInput.value.trim();

  if (!apiKey) {
    showStatus('APIキーを入力してください。', true);
    return;
  }
  if (!rawUrl) {
    showStatus('チャンネルURLを入力してください。', true);
    return;
  }

  setLoading(true);
  resultEl.classList.add('hidden');
  showStatus('チャンネル情報を取得中...');

  try {
    const channelId = await resolveChannelId(rawUrl, apiKey);
    if (!channelId) {
      showStatus('チャンネルが見つかりませんでした。URLを確認してください。', true);
      return;
    }

    const channel = await fetchChannel(channelId, apiKey);
    if (!channel) {
      showStatus('チャンネル情報の取得に失敗しました。', true);
      return;
    }

    renderChannel(channel);

    showStatus('人気動画を取得中...');
    const videos = await fetchTopVideos(channelId, apiKey);
    renderTopVideos(videos);

    showStatus('');
    resultEl.classList.remove('hidden');
  } catch (err) {
    showStatus(err.message || '取得中にエラーが発生しました。', true);
  } finally {
    setLoading(false);
  }
}

function setLoading(isLoading) {
  searchBtn.disabled = isLoading;
  searchBtn.textContent = isLoading ? '検索中...' : '検索';
}

function showStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle('error', isError);
}

async function apiGet(path, params) {
  const url = new URL(`${API_BASE}/${path}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

  const res = await fetch(url.toString());
  const data = await res.json();

  if (!res.ok) {
    const message = data && data.error && data.error.message
      ? data.error.message
      : `APIエラー (HTTP ${res.status})`;
    throw new Error(message);
  }
  return data;
}

// Determine channel ID from a pasted URL, handle, or raw ID/username.
async function resolveChannelId(rawInput, apiKey) {
  let value = rawInput;

  // Try to parse as a URL first.
  try {
    const url = new URL(rawInput);
    const segments = url.pathname.split('/').filter(Boolean);

    if (segments.length >= 2 && segments[0] === 'channel') {
      return segments[1];
    }
    if (segments.length >= 1 && segments[0].startsWith('@')) {
      return resolveByHandle(segments[0], apiKey);
    }
    if (segments.length >= 2 && (segments[0] === 'c' || segments[0] === 'user')) {
      return resolveByUsernameOrSearch(segments[1], apiKey);
    }
    if (segments.length === 1) {
      value = segments[0];
    }
  } catch (e) {
    // Not a full URL; fall through to treat the raw value as an ID/handle/name.
  }

  value = value.trim();

  if (value.startsWith('@')) {
    return resolveByHandle(value, apiKey);
  }
  if (/^UC[a-zA-Z0-9_-]{10,}$/.test(value)) {
    return value;
  }

  return resolveByUsernameOrSearch(value, apiKey);
}

async function resolveByHandle(handle, apiKey) {
  const data = await apiGet('channels', {
    part: 'id',
    forHandle: handle,
    key: apiKey,
  });
  if (data.items && data.items.length > 0) {
    return data.items[0].id;
  }
  // Fall back to search if forHandle did not resolve.
  return resolveBySearch(handle, apiKey);
}

async function resolveByUsernameOrSearch(name, apiKey) {
  const data = await apiGet('channels', {
    part: 'id',
    forUsername: name,
    key: apiKey,
  });
  if (data.items && data.items.length > 0) {
    return data.items[0].id;
  }
  return resolveBySearch(name, apiKey);
}

async function resolveBySearch(query, apiKey) {
  const data = await apiGet('search', {
    part: 'snippet',
    type: 'channel',
    q: query,
    maxResults: 1,
    key: apiKey,
  });
  if (data.items && data.items.length > 0) {
    return data.items[0].snippet.channelId || data.items[0].id.channelId;
  }
  return null;
}

async function fetchChannel(channelId, apiKey) {
  const data = await apiGet('channels', {
    part: 'snippet,statistics',
    id: channelId,
    key: apiKey,
  });
  if (!data.items || data.items.length === 0) return null;
  return data.items[0];
}

async function fetchTopVideos(channelId, apiKey) {
  const searchData = await apiGet('search', {
    part: 'id',
    channelId: channelId,
    type: 'video',
    order: 'viewCount',
    maxResults: 5,
    key: apiKey,
  });

  const videoIds = (searchData.items || [])
    .map((item) => item.id && item.id.videoId)
    .filter(Boolean);

  if (videoIds.length === 0) return [];

  const videosData = await apiGet('videos', {
    part: 'snippet,statistics',
    id: videoIds.join(','),
    key: apiKey,
  });

  const videos = videosData.items || [];
  // Preserve the viewCount-descending order returned by the search results.
  videos.sort((a, b) => Number(b.statistics.viewCount || 0) - Number(a.statistics.viewCount || 0));
  return videos;
}

function renderChannel(channel) {
  const { snippet, statistics } = channel;

  channelThumbnail.src = snippet.thumbnails && (snippet.thumbnails.medium || snippet.thumbnails.default)
    ? (snippet.thumbnails.medium || snippet.thumbnails.default).url
    : '';
  channelThumbnail.alt = snippet.title;
  channelTitle.textContent = snippet.title;
  channelDescription.textContent = snippet.description || '';

  viewCountEl.textContent = formatNumber(statistics.viewCount);
  subscriberCountEl.textContent = statistics.hiddenSubscriberCount
    ? '非公開'
    : formatNumber(statistics.subscriberCount);
  videoCountEl.textContent = formatNumber(statistics.videoCount);
}

function renderTopVideos(videos) {
  topVideosEl.innerHTML = '';

  if (videos.length === 0) {
    topVideosEl.innerHTML = '<li>動画が見つかりませんでした。</li>';
    return;
  }

  videos.forEach((video, index) => {
    const { snippet, statistics, id } = video;
    const thumbnail = snippet.thumbnails && (snippet.thumbnails.medium || snippet.thumbnails.default)
      ? (snippet.thumbnails.medium || snippet.thumbnails.default).url
      : '';

    const li = document.createElement('li');
    li.className = 'video-item';
    li.innerHTML = `
      <span class="rank">${index + 1}</span>
      <img src="${thumbnail}" alt="${escapeHtml(snippet.title)}">
      <div class="video-info">
        <a href="https://www.youtube.com/watch?v=${encodeURIComponent(id)}" target="_blank" rel="noopener noreferrer">${escapeHtml(snippet.title)}</a>
        <span class="meta">再生回数: ${formatNumber(statistics.viewCount)} 回 ・ 公開日: ${formatDate(snippet.publishedAt)}</span>
      </div>
    `;
    topVideosEl.appendChild(li);
  });
}

function formatNumber(value) {
  if (value === undefined || value === null) return '-';
  const num = Number(value);
  if (Number.isNaN(num)) return '-';
  return num.toLocaleString('ja-JP');
}

function formatDate(isoString) {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('ja-JP');
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}
