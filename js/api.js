// 靜態 JSON 優先 + Google Apps Script 即時備援 + localStorage 秒開快取（Stale-While-Revalidate）
import { SITE_CONFIG } from './config.js';

const CACHE_PREFIX = 'alley_art_cache_v2:';
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 最長保留 24 小時（背景仍會靜默更新）
const inFlightRequests = new Map();

/**
 * 將查詢參數對應至站內靜態 JSON 路徑（由 GitHub Actions 定時從試算表同步）
 */
function getStaticDataPath(params) {
  const type = String(params.type || '').trim();
  const id = String(params.id || '').trim();

  if (type === 'exhibition') {
    if (id === 'current') return './data/exhibition-current.json';
    if (id) return `./data/exhibitions/${encodeURIComponent(id)}.json`;
  }
  if (type === 'exhibitions_list') return './data/exhibitions-list.json';
  if (type === 'artists_list') return './data/artists-list.json';
  if (type === 'artist' && id) return `./data/artists/${encodeURIComponent(id)}.json`;
  if (type === 'articles') return './data/articles.json';
  if (type === 'opencall') return './data/opencall.json';

  return '';
}

function buildQueryKey(params) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') {
      search.set(k, String(v));
    }
  }
  return search.toString();
}

function readLocalCache(cacheKey) {
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || Date.now() - parsed.ts > CACHE_MAX_AGE_MS) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeLocalCache(cacheKey, data) {
  try {
    localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // 忽略私密瀏覽模式或容量上限
  }
}

async function fetchJsonWithTimeout(url, timeoutMs, cacheMode = 'default') {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      cache: cacheMode,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    if (data && data.error) {
      throw new Error(String(data.error));
    }
    return data;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * 優先從站內靜態 JSON（CDN 毫秒級載入）抓取；若尚未同步（404）或網路異常則自動退回即時 GAS API
 */
async function fetchFromSource(params, queryKey, forceLive = false) {
  const dedupeKey = `${forceLive ? 'live:' : 'auto:'}${queryKey}`;
  if (inFlightRequests.has(dedupeKey)) {
    return inFlightRequests.get(dedupeKey);
  }

  const task = (async () => {
    const staticPath = getStaticDataPath(params);

    if (!forceLive && staticPath) {
      try {
        // 使用 no-cache 搭配 ETag，未異動時 304 秒回、有同步更新時立即取得最新 JSON
        return await fetchJsonWithTimeout(staticPath, 8000, 'no-cache');
      } catch {
        // 靜態檔不存在（例如剛新增展覽尚未同步）時無縫退回即時 GAS API
      }
    }

    const liveUrl = `${SITE_CONFIG.apiUrl}?${queryKey}`;
    try {
      return await fetchJsonWithTimeout(liveUrl, 25000, 'default');
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('連線逾時，請稍後再試。');
      }
      throw err;
    }
  })();

  inFlightRequests.set(dedupeKey, task);
  try {
    return await task;
  } finally {
    inFlightRequests.delete(dedupeKey);
  }
}

/**
 * 取得藝廊資料（支援 Stale-While-Revalidate：有快取先秒開，同時背景靜默更新）
 * @param {Record<string, string>} params
 * @param {{ bypassCache?: boolean, onUpdate?: (freshData: any) => void }} [options]
 */
export async function fetchApi(params, options = {}) {
  const queryKey = buildQueryKey(params);
  const cacheKey = `${CACHE_PREFIX}${queryKey}`;

  if (!options.bypassCache) {
    const cached = readLocalCache(cacheKey);
    if (cached) {
      // 背景靜默檢查最新資料，若有更新再無縫重繪
      fetchFromSource(params, queryKey, false)
        .then((fresh) => {
          const prevStr = JSON.stringify(cached);
          const nextStr = JSON.stringify(fresh);
          writeLocalCache(cacheKey, fresh);
          if (prevStr !== nextStr && typeof options.onUpdate === 'function') {
            options.onUpdate(fresh);
          }
        })
        .catch(() => {
          // 背景更新失敗時維持現有快取畫面
        });

      return cached;
    }
  }

  const data = await fetchFromSource(params, queryKey, Boolean(options.bypassCache));
  writeLocalCache(cacheKey, data);
  return data;
}

/**
 * 於瀏覽器空閒時背景預先載入常用頁面資料，讓使用者切換導覽分頁時幾乎零等待
 * @param {string} [excludeType]
 */
export function prefetchCommonData(excludeType = '') {
  const targets = [
    { type: 'exhibition', id: 'current' },
    { type: 'exhibitions_list' },
    { type: 'artists_list' },
    { type: 'articles' },
    { type: 'opencall' },
  ].filter((t) => t.type !== excludeType);

  const run = () => {
    targets.forEach((params) => {
      const queryKey = buildQueryKey(params);
      const cacheKey = `${CACHE_PREFIX}${queryKey}`;
      if (readLocalCache(cacheKey)) return;
      fetchFromSource(params, queryKey, false)
        .then((data) => writeLocalCache(cacheKey, data))
        .catch(() => {});
    });
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 2500 });
  } else {
    window.setTimeout(run, 900);
  }
}
