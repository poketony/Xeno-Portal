import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const sources = JSON.parse(await readFile(new URL('sources.json', import.meta.url), 'utf8'));
const sourceById = new Map(sources.map(source => [source.id, source]));
const sourceHosts = new Set(sources.map(source => new URL(source.url).hostname));
const destination = new URL('받은 HTML/', import.meta.url);
const token = randomUUID();
const sizeLimit = 8 * 1024 * 1024;
const jobs = new Map();
await mkdir(destination, { recursive: true });

function isSourceUrl(url) {
  return url.protocol === 'https:' && !url.port && !url.username && !url.password && sourceHosts.has(url.hostname);
}

for (const source of sources) {
  if (!/^[a-z0-9-]+$/.test(source.id) || source.file !== `${source.id}.html` || !isSourceUrl(new URL(source.url))) {
    throw new Error('목록에 잘못된 주소 또는 파일명이 있습니다.');
  }
}

async function isSaved(file) {
  try {
    const info = await stat(new URL(file, destination));
    return info.isFile() && info.size > 0;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function download(source) {
  if (await isSaved(source.file)) return;

  const signal = AbortSignal.timeout(25000);
  let url = new URL(source.url);
  for (let hop = 0; hop < 6; hop++) {
    if (!isSourceUrl(url)) throw new Error('목록 밖의 사이트로 이동했습니다. 원문 링크에서 확인해 주세요.');
    const response = await fetch(url, { redirect: 'manual', signal });
    if (response.status >= 300 && response.status < 400 && response.headers.has('location')) {
      await response.body?.cancel();
      url = new URL(response.headers.get('location'), url);
      continue;
    }

    if (!response.ok || !/^(text\/html|application\/xhtml\+xml)\b/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel();
      throw new Error(`HTML을 받지 못했습니다. (HTTP ${response.status})`);
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > sizeLimit) throw new Error('HTML이 8MB를 초과합니다.');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks, size);
    const sample = bytes.toString('latin1', 0, Math.min(size, 4096));
    if (!/<(?:!doctype\s+html|html[\s>]|head[\s>])/i.test(sample) || /<title>\s*Wayback Machine\s*<\/title>/i.test(sample)) {
      throw new Error('원문 HTML을 확인할 수 없습니다.');
    }
    await writeFile(new URL(source.file, destination), bytes, { flag: 'wx' });
    return;
  }
  throw new Error('주소가 여러 번 바뀌었습니다. 원문 링크에서 확인해 주세요.');
}

const htmlEscape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

async function render() {
  const groups = Map.groupBy(sources, source => source.interview);
  let saved = 0;
  let pendingGroups = 0;
  const sections = [];
  for (const [name, group] of groups) {
    const rows = [];
    let hasPending = false;
    for (const source of group) {
      const ready = await isSaved(source.file);
      if (ready) saved++;
      else hasPending = true;
      rows.push(`<li data-id="${htmlEscape(source.id)}" data-saved="${ready}">
        <div><strong>${source.page}쪽${source.title ? ' · ' + htmlEscape(source.title) : ''}</strong><small data-status>${ready ? '저장됨' : '대기'}</small><small class="filename">${htmlEscape(source.file)}</small></div>
        <a href="${htmlEscape(source.url)}" target="_blank" rel="noopener noreferrer">원문 열기</a>
        <button type="button" data-download ${ready ? 'disabled' : ''}>HTML 받기</button>
      </li>`);
    }
    if (hasPending) pendingGroups++;
    sections.push(`<section><h2>${htmlEscape(name)}</h2><ul>${rows.join('')}</ul></section>`);
  }

  return `<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>빠진 인터뷰 HTML 받기</title>
<style>
  :root { font-family: 'Malgun Gothic', system-ui, sans-serif; color: #edf2fb; background: #111824; color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; }
  main { max-width: 68rem; margin: auto; padding: 2rem 1rem; }
  h1 { margin: 0 0 1rem; font-size: clamp(1.75rem, 4vw, 2.5rem); }
  h2 { margin: 0 0 .7rem; font-size: 1.12rem; }
  p { line-height: 1.7; }
  .controls { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; margin: 1.4rem 0 1.7rem; }
  button { padding: .58rem .9rem; border: 1px solid #667eaa; border-radius: .45rem; background: #263a5b; color: inherit; font: inherit; cursor: pointer; }
  button:not(:disabled):hover { background: #395582; }
  button:disabled { opacity: .55; cursor: default; }
  #all { background: #416cdc; border-color: #7196f3; font-weight: bold; }
  section { padding: 1rem; background: #1a2536; border: 1px solid #334159; border-radius: .6rem; margin-bottom: 1rem; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { display: flex; align-items: center; flex-wrap: wrap; gap: .65rem 1rem; padding: .6rem 0; border-top: 1px solid #334159; }
  li div { flex: 1 1 15rem; }
  small { color: #b9c9e5; display: block; margin-top: .2rem; }
  [data-saved="true"] small { color: #93e5b5; }
  [data-error="true"] small { color: #ffd1ad; }
  a { color: #b6ceff; }
  code, .filename { overflow-wrap: anywhere; }
  .filename { opacity: .8; }
</style>
<main>
  <h1>빠진 인터뷰 HTML 받기</h1>
  <p>현재 받을 원문은 ${pendingGroups}건, ${sources.length - saved}쪽입니다. 받은 파일은 아래 폴더에 저장됩니다.</p>
  <p><code>${htmlEscape(fileURLToPath(destination))}</code></p>
  <div class="controls">
    <button type="button" id="all" ${saved === sources.length ? 'disabled' : ''}>남은 HTML 모두 받기</button>
    <span id="progress" role="status">${saved} / ${sources.length}쪽 저장</span>
  </div>
  <p>저장에 실패한 쪽은 다시 받거나, 원문을 열어 <kbd>Ctrl</kbd>+<kbd>S</kbd>로 같은 폴더에 표시된 파일명으로 저장할 수 있습니다.</p>
  ${sections.join('')}
</main>
<script>
  const rows = Array.from(document.querySelectorAll('[data-id]'));
  const allButton = document.querySelector('#all');
  const progress = document.querySelector('#progress');
  let batch = false;
  let active = 0;

  function refresh() {
    const saved = rows.filter(row => row.dataset.saved === 'true').length;
    const failed = rows.filter(row => row.dataset.error === 'true').length;
    progress.textContent = saved + ' / ' + rows.length + '쪽 저장' + (failed ? ' · 실패 ' + failed + '쪽' : '');
    allButton.disabled = batch || active > 0 || saved === rows.length;
    for (const row of rows) {
      row.querySelector('button').disabled = batch || row.dataset.loading === 'true' || row.dataset.saved === 'true';
    }
  }

  async function save(row) {
    const status = row.querySelector('[data-status]');
    row.dataset.loading = 'true';
    row.dataset.error = 'false';
    active++;
    status.textContent = '받는 중…';
    refresh();
    try {
      const response = await fetch('/download/' + row.dataset.id, { method: 'POST', headers: { 'X-Download-Token': ${JSON.stringify(token)} } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      row.dataset.saved = 'true';
      status.textContent = '저장됨';
    } catch (error) {
      row.dataset.error = 'true';
      status.textContent = error.message;
    } finally {
      active--;
      row.dataset.loading = 'false';
      refresh();
    }
  }

  for (const row of rows) row.querySelector('button').addEventListener('click', () => save(row));
  allButton.addEventListener('click', async () => {
    batch = true;
    refresh();
    for (const row of rows) {
      if (row.dataset.saved !== 'true') await save(row);
    }
    batch = false;
    refresh();
  });
</script>
</html>`;
}

function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

const server = createServer(async (request, response) => {
  const address = server.address();
  const host = `127.0.0.1:${address.port}`;
  if (request.headers.host !== host) return sendJson(response, 403, { error: '로컬 주소에서 열어 주세요.' });
  try {
    if (request.method === 'GET' && request.url === '/') {
      const page = await render();
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return response.end(page);
    }
    const match = /^\/download\/([a-z0-9-]+)$/.exec(request.url);
    const source = match && sourceById.get(match[1]);
    if (!source || request.method !== 'POST') return sendJson(response, 404, { error: '목록에 없는 쪽입니다.' });
    if (request.headers['x-download-token'] !== token || (request.headers.origin && request.headers.origin !== `http://${host}`)) {
      return sendJson(response, 403, { error: '다운로드 화면에서 버튼을 눌러 주세요.' });
    }
    if (!jobs.has(source.id)) jobs.set(source.id, download(source).finally(() => jobs.delete(source.id)));
    await jobs.get(source.id);
    return sendJson(response, 200, { saved: source.file });
  } catch (error) {
    const message = error.name === 'TimeoutError' ? '원문 서버 응답이 늦습니다. 다시 시도해 주세요.' : error.message;
    return sendJson(response, 502, { error: message });
  }
});

server.listen(0, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}/`;
  console.log(url);
  if (process.argv.includes('--no-browser')) return;
  const browser = spawn('explorer.exe', [url], { detached: true, stdio: 'ignore', windowsHide: true });
  browser.on('error', () => console.log('Open the address above in your browser.'));
  browser.unref();
});
