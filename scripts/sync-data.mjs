// 從 Google Apps Script API 同步所有藝廊資料為站內靜態 JSON（零外部套件依賴，Node 20+ 可直接執行）
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

const API_URL =
  process.env.ALLEY_ART_API_URL ||
  'https://script.google.com/macros/s/AKfycbwSAv9YX4CYCIxWIBYOxkR7oQm8gNJPIiEbcQ6CUdJxLSuTnwceRBrGQ0r8wqXunk26/exec';

const CONCURRENCY = 4;
const MAX_RETRIES = 3;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(params, attempt = 1) {
  const search = new URLSearchParams(params);
  const url = `${API_URL}?${search.toString()}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    if (data && data.error) {
      throw new Error(`API error: ${data.error}`);
    }
    return data;
  } catch (err) {
    if (attempt < MAX_RETRIES) {
      console.warn(`Retry ${attempt}/${MAX_RETRIES - 1} for ${search.toString()}: ${err.message}`);
      await sleep(1200 * attempt);
      return fetchJson(params, attempt + 1);
    }
    throw new Error(`Failed ${search.toString()}: ${err.message}`);
  }
}

async function writeJsonIfChanged(filePath, data) {
  const nextContent = `${JSON.stringify(data, null, 2)}\n`;
  try {
    const prevContent = await readFile(filePath, 'utf8');
    if (prevContent === nextContent) {
      return false;
    }
  } catch {
    // 檔案尚未存在
  }
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, nextContent, 'utf8');
  return true;
}

async function runPool(items, concurrency, worker) {
  const results = [];
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

async function cleanupStaleFiles(dirPath, validFilenames) {
  let removed = 0;
  try {
    const entries = await readdir(dirPath);
    for (const name of entries) {
      if (name.endsWith('.json') && !validFilenames.has(name)) {
        await rm(path.join(dirPath, name), { force: true });
        removed++;
      }
    }
  } catch {
    // 目錄尚未建立
  }
  return removed;
}

async function main() {
  console.log('Syncing Alley Art gallery data from Google Apps Script...');
  await mkdir(path.join(DATA_DIR, 'exhibitions'), { recursive: true });
  await mkdir(path.join(DATA_DIR, 'artists'), { recursive: true });

  let changedFiles = 0;

  // 1. 抓取 5 個主端點
  const [currentExh, exhibitionsList, artistsList, articles, opencall] = await Promise.all([
    fetchJson({ type: 'exhibition', id: 'current' }),
    fetchJson({ type: 'exhibitions_list' }),
    fetchJson({ type: 'artists_list' }),
    fetchJson({ type: 'articles' }),
    fetchJson({ type: 'opencall' }),
  ]);

  const topWrites = await Promise.all([
    writeJsonIfChanged(path.join(DATA_DIR, 'exhibition-current.json'), currentExh),
    writeJsonIfChanged(path.join(DATA_DIR, 'exhibitions-list.json'), exhibitionsList),
    writeJsonIfChanged(path.join(DATA_DIR, 'artists-list.json'), artistsList),
    writeJsonIfChanged(path.join(DATA_DIR, 'articles.json'), articles),
    writeJsonIfChanged(path.join(DATA_DIR, 'opencall.json'), opencall),
  ]);
  changedFiles += topWrites.filter(Boolean).length;

  // 2. 抓取所有個別展覽詳情
  const exhItems = Array.isArray(exhibitionsList?.items) ? exhibitionsList.items : [];
  const exhIds = exhItems.map((x) => String(x.id || '').trim()).filter(Boolean);
  const validExhFiles = new Set();

  await runPool(exhIds, CONCURRENCY, async (id) => {
    const data = await fetchJson({ type: 'exhibition', id });
    const filename = `${encodeURIComponent(id)}.json`;
    validExhFiles.add(filename);
    const changed = await writeJsonIfChanged(path.join(DATA_DIR, 'exhibitions', filename), data);
    if (changed) changedFiles++;
    console.log(`  [exhibition] ${id}${changed ? ' (updated)' : ''}`);
  });

  changedFiles += await cleanupStaleFiles(path.join(DATA_DIR, 'exhibitions'), validExhFiles);

  // 3. 抓取所有個別藝術家詳情
  const artistItems = Array.isArray(artistsList?.items) ? artistsList.items : [];
  const artistIds = artistItems.map((x) => String(x.id || '').trim()).filter(Boolean);
  const validArtistFiles = new Set();

  await runPool(artistIds, CONCURRENCY, async (id) => {
    const data = await fetchJson({ type: 'artist', id });
    const filename = `${encodeURIComponent(id)}.json`;
    validArtistFiles.add(filename);
    const changed = await writeJsonIfChanged(path.join(DATA_DIR, 'artists', filename), data);
    if (changed) changedFiles++;
    console.log(`  [artist] ${id}${changed ? ' (updated)' : ''}`);
  });

  changedFiles += await cleanupStaleFiles(path.join(DATA_DIR, 'artists'), validArtistFiles);

  // 只有在實際資料有變動時才更新 meta.json，避免無意義的空 commit
  const metaPath = path.join(DATA_DIR, 'meta.json');
  let metaExists = true;
  try {
    await readFile(metaPath, 'utf8');
  } catch {
    metaExists = false;
  }

  if (changedFiles > 0 || !metaExists) {
    await writeJsonIfChanged(metaPath, {
      updatedAt: new Date().toISOString(),
      counts: {
        exhibitions: exhIds.length,
        artists: artistIds.length,
        articles: Array.isArray(articles?.items) ? articles.items.length : 0,
      },
    });
  }

  console.log(
    `Sync complete! Exhibitions: ${exhIds.length}, Artists: ${artistIds.length}, Changed files: ${changedFiles}`
  );
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
