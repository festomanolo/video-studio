// Video Studio GUI — vanilla JS, served by `vs gui`.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const api = async (path, opts = {}) => {
  const r = await fetch(path, { headers: opts.body && !(opts.body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}, ...opts });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const toast = (msg, ms = 2600) => {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), ms);
};
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const fmtTime = (s) => (s < 60 ? `${Math.round(s)}s` : `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s`);

// ---------------------------------------------------------------- tabs & segmented controls
function show(view) {
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === `view-${view}`));
  store.set('view', view);
  if (view === 'library') loadLibrary();
  if (view === 'publish') loadPublish();
  if (view === 'devices') loadDevices();
  if (view === 'calendar' && typeof loadCalendar === 'function') loadCalendar();
  if (view === 'skills' && typeof loadSkillsView === 'function') loadSkillsView();
}
$$('#tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
$$('.seg').forEach((seg) =>
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $$('button', seg).forEach((x) => x.classList.toggle('on', x === b));
    seg.dispatchEvent(new CustomEvent('change', { detail: b.dataset.v }));
    const saved = store.get('opts', {});
    saved[seg.dataset.name] = b.dataset.v;
    store.set('opts', saved);
  }),
);
const segVal = (name) => $(`.seg[data-name="${name}"] button.on`)?.dataset.v;
for (const [k, v] of Object.entries(store.get('opts', {}))) {
  const b = $(`.seg[data-name="${k}"] button[data-v="${v}"]`);
  if (b) $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', x === b));
}

// ---------------------------------------------------------------- health
async function health() {
  try {
    const h = await api('/api/health');
    $('#health').innerHTML = [
      `<span class="pill ${agentOk() ? 'ok' : 'warn'}" title="${esc(agentInfo()?.version || 'not found on PATH')}">${esc(agentInfo()?.label || 'Agent')}</span>`,
      `<span class="pill ${h.voxcpm ? 'ok' : 'warn'}">Voice clone</span>`,
      `<span class="pill ${h.autopost ? 'ok' : 'warn'}" title="${h.autopost ? '' : 'AUTOPOST_API_KEY not set'}">AutoPost</span>`,
      `<span class="pill ${h.busy ? 'busy' : 'ok'}">${h.busy ? 'Rendering' : 'Idle'}</span>`,
    ].join('');
  } catch {}
}

// ---------------------------------------------------------------- screenshots
const batch = `b${Date.now().toString(36)}`;
let uploads = []; // {path, url, name, pending}
const drop = $('#drop');
drop.addEventListener('click', (e) => { if (!e.target.closest('.thumb')) $('#files').click(); });
drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#files').click(); } });
$('#files').addEventListener('change', (e) => addFiles([...e.target.files]));
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => addFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))));
window.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (files.length && $('#view-create').classList.contains('on')) addFiles(files);
});

async function addFiles(files) {
  for (const f of files) {
    const item = { name: f.name, url: URL.createObjectURL(f), pending: true };
    uploads.push(item);
    renderThumbs();
    try {
      const r = await fetch(`/api/uploads?batch=${batch}&name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      item.path = j.path;
    } catch (err) {
      toast(`Upload failed: ${err.message}`);
      uploads = uploads.filter((u) => u !== item);
    }
    item.pending = false;
    renderThumbs();
  }
}
function renderThumbs() {
  $('#thumbs').innerHTML = uploads
    .map((u, i) => `<div class="thumb ${u.pending ? 'up' : ''}"><img src="${u.url}" alt=""><button type="button" data-i="${i}" aria-label="Remove">×</button></div>`)
    .join('');
  $('.drop-empty').style.display = uploads.length ? 'none' : '';
  $('#devrow').hidden = !uploads.length;
}
$('#thumbs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-i]');
  if (!b) return;
  e.stopPropagation();
  uploads.splice(+b.dataset.i, 1);
  renderThumbs();
});

// ---------------------------------------------------------------- devices
let devices = [];
async function ensureDevices() {
  if (devices.length) return devices;
  const d = await api('/api/devices').catch(() => ({ devices: [] }));
  devices = d.devices || [];
  $('#dev-src').textContent = d.source || '';
  const sel = $('#device');
  sel.innerHTML = devices.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('') || '<option value="galaxy-s24-ultra">Galaxy S24 Ultra</option>';
  sel.value = store.get('device', 'galaxy-s24-ultra');
  syncOrientations();
  return devices;
}
function syncOrientations() {
  const d = devices.find((x) => x.id === $('#device').value);
  const os = d?.orientations || ['portrait', 'right', 'left'];
  $('#orientation').innerHTML = os.map((o) => `<option>${esc(o)}</option>`).join('');
  $('#orientation').value = os.includes('right') ? 'right' : os[0];
}
$('#device').addEventListener('change', () => { store.set('device', $('#device').value); syncOrientations(); });
async function loadDevices() {
  await ensureDevices();
  $('#devices').innerHTML = devices.length
    ? devices
        .map((d) => {
          const w = d.screen?.width_mm || d.screen?.w || 70;
          const h = d.screen?.height_mm || d.screen?.h || 150;
          const k = 96 / Math.max(w, h);
          return `<div class="dcard"><div class="dshape"><div style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px"></div></div><b>${esc(d.name)}</b><div class="tags"><span class="tag">${esc(d.kind)}</span>${(d.orientations || []).map((o) => `<span class="tag">${esc(o)}</span>`).join('')}</div></div>`;
        })
        .join('')
    : '<p class="muted">Mockup app not found. Set MOCKUP_DIR to its folder.</p>';
}

// ---------------------------------------------------------------- product folder (shared with the mockup app)
const prod = { folder: '', screens: [], picked: new Set(), brief: null };
async function loadFolders() {
  const d = await api('/api/ads').catch((e) => ({ folders: [], error: e.message }));
  $('#prod-root').textContent = d.error ? d.error : d.root || '';
  const sel = $('#prod-folder');
  sel.innerHTML = '<option value="">None: no product folder</option>' + (d.folders || []).map((f) => `<option value="${esc(f.name)}">${esc(f.name)} · ${f.images} images${f.brief ? ' · brief ✓' : ''}</option>`).join('');
  const last = store.get('productFolder', '');
  if (last && (d.folders || []).some((f) => f.name === last)) {
    sel.value = last;
    openFolder(last);
  }
}
$('#prod-folder').addEventListener('change', (e) => {
  store.set('productFolder', e.target.value);
  openFolder(e.target.value);
});
async function openFolder(name) {
  prod.folder = name;
  $('#prod-body').hidden = !name;
  if (!name) return;
  $('#prod-grid').innerHTML = '<p class="muted">Scanning screenshots… (the first scan of a big folder takes a few seconds)</p>';
  $('#prod-meta').textContent = '';
  try {
    const d = await api(`/api/ads/index?folder=${encodeURIComponent(name)}`);
    if (prod.folder !== name) return;
    prod.screens = d.screens;
    prod.brief = d.brief;
    const saved = store.get(`picked:${name}`, null);
    prod.picked = new Set((saved || d.screens.map((s) => s.id)).filter((id) => d.screens.some((s) => s.id === id && !s.skip)));
    renderProduct();
  } catch (err) {
    $('#prod-grid').innerHTML = `<p class="muted">${esc(err.message)}</p>`;
  }
}
function renderProduct() {
  const show = segVal('show') || 'both';
  const vis = (s) => show === 'both' || s.cls === show;
  const use = prod.screens.filter((s) => !s.skip && vis(s) && prod.picked.has(s.id));
  const undescribed = use.filter((s) => !s.title);
  const sheets = Math.ceil(undescribed.filter((s) => s.cls === 'mobile').length / 8) + Math.ceil(undescribed.filter((s) => s.cls === 'desktop').length / 6);
  const m = prod.screens.filter((s) => !s.skip && s.cls === 'mobile').length;
  const dsk = prod.screens.filter((s) => !s.skip && s.cls === 'desktop').length;
  $('#prod-meta').innerHTML = [
    prod.brief?.product ? `<b>${esc(prod.brief.product)}</b>${prod.brief.oneLiner ? ` · ${esc(prod.brief.oneLiner)}` : ''}` : '',
    `<span>${use.length} of ${prod.screens.length} screens in this video · ${m} mobile · ${dsk} desktop</span>`,
    undescribed.length
      ? `<span class="tok warn">${undescribed.length} not described yet: Claude reads ${sheets} contact sheet${sheets === 1 ? '' : 's'} once (~${(sheets * 1.5).toFixed(1)}k tokens), then saves a brief</span>`
      : `<span class="tok ok">Brief covers every screen: no images are sent to Claude</span>`,
  ].filter(Boolean).join('');
  $('#prod-grid').innerHTML = prod.screens
    .map((s) => {
      const off = !prod.picked.has(s.id) || s.skip;
      const hs = (s.hotspots || []).map((h) => {
        const b = (h.box || []).map((x) => (x > 1.5 ? x : x * 100));
        return b.length === 4 ? `<i class="hs" style="left:${b[0]}%;top:${b[1]}%;width:${b[2]}%;height:${b[3]}%" title="${esc(h.label)}"></i>` : '';
      }).join('');
      return `<div class="pcard${off ? ' off' : ''}${s.skip ? ' skip' : ''}${vis(s) ? '' : ' hide'}" data-id="${esc(s.id)}">
        <div class="pimg" data-act="pick" title="${s.skip ? 'Hidden from this folder' : off ? 'Click to use in this video' : 'Click to leave out of this video'}"><span class="pin"><img loading="lazy" src="/api/ads/thumb?folder=${encodeURIComponent(prod.folder)}&id=${encodeURIComponent(s.id)}" alt="">${hs}</span><em>${s.n}</em>${s.raw ? '' : '<u>mockup</u>'}</div>
        <div class="pfoot"><span class="ptitle" title="${esc(s.id)}">${esc(s.title || s.id)}</span>
          <button type="button" class="cls ${s.cls}" data-act="cls" title="Click to switch mobile/desktop">${s.cls === 'mobile' ? 'Mobile' : 'Desktop'}</button>
          <button type="button" class="x" data-act="skip" title="${s.skip ? 'Restore' : 'Hide from this folder (saved)'}">${s.skip ? '↺' : '×'}</button></div>
      </div>`;
    })
    .join('');
}
$('.seg[data-name="show"]').addEventListener('change', () => prod.folder && renderProduct());
$('#prod-grid').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-act]');
  const card = e.target.closest('.pcard');
  if (!act || !card) return;
  const s = prod.screens.find((x) => x.id === card.dataset.id);
  if (!s) return;
  if (act.dataset.act === 'pick') {
    if (s.skip) return;
    prod.picked.has(s.id) ? prod.picked.delete(s.id) : prod.picked.add(s.id);
    store.set(`picked:${prod.folder}`, [...prod.picked]);
  } else {
    const patch = act.dataset.act === 'cls' ? { id: s.id, cls: s.cls === 'mobile' ? 'desktop' : 'mobile' } : { id: s.id, skip: !s.skip };
    try {
      await api(`/api/ads/overrides?folder=${encodeURIComponent(prod.folder)}`, { method: 'POST', body: JSON.stringify(patch) });
      if (patch.cls) s.cls = patch.cls;
      if (patch.skip !== undefined) {
        s.skip = patch.skip;
        if (!s.skip) prod.picked.add(s.id);
      }
    } catch (err) {
      return toast(err.message);
    }
  }
  renderProduct();
});
loadFolders();

// ---------------------------------------------------------------- start a job
$('#composer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const prompt = $('#prompt').value.trim();
  if (!prompt) return $('#prompt').focus();
  if (uploads.some((u) => u.pending)) return toast('Screenshots are still uploading…');
  $('#go').disabled = true;
  try {
    const body = {
      prompt,
      mode: segVal('mode'),
      format: segVal('format'),
      language: segVal('language'),
      avatar: segVal('avatar') !== 'off',
      quality: segVal('quality'),
      voice: $('#voice').value || 'clone',
      agent: $('#agent').value || 'claude',
      look: composerLook.value(),
      uploads: uploads.map((u) => u.path).filter(Boolean),
      device: $('#device').value || 'galaxy-s24-ultra',
      orientation: $('#orientation').value || 'right',
      ...(typeof engineBody === 'function' ? engineBody() : {}),
    };
    const film = body.engine && body.engine !== 'studio';
    if (prod.folder && !film) {
      const show = segVal('show') || 'both';
      const screens = prod.screens.filter((s) => !s.skip && prod.picked.has(s.id) && (show === 'both' || s.cls === show)).map((s) => s.id);
      if (!screens.length) throw new Error('Pick at least one screen (or set Product screens to None)');
      body.product = { folder: prod.folder, show, purpose: segVal('purpose') || 'ad', screens };
    }
    const { id } = await api('/api/jobs', { method: 'POST', body: JSON.stringify(body) });
    watch(id);
    loadJobs();
    toast(film ? `Started — ${agentInfo()?.label || 'the agent'} runs the ${engineLabel(body.engine)} engine` : `Started — ${agentInfo()?.label || 'the agent'} is writing the script`);
  } catch (err) {
    toast(err.message);
  } finally {
    $('#go').disabled = false;
  }
});
$('#prompt').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('#composer').requestSubmit(); });

// ---------------------------------------------------------------- jobs list
async function loadJobs() {
  const jobs = await api('/api/jobs').catch(() => []);
  $('#jobs').innerHTML = jobs.length
    ? jobs
        .map((j) => `<li class="j ${j.id === cur?.id ? 'sel' : ''}" data-id="${j.id}"><span class="jt">${esc(j.prompt)}</span><span class="js">${esc(j.status)} · ${esc(j.project)}</span></li>`)
        .join('')
    : '<li class="muted">Nothing yet.</li>';
}
$('#jobs').addEventListener('click', (e) => { const li = e.target.closest('li[data-id]'); if (li) watch(li.dataset.id); });

// ---------------------------------------------------------------- run view
const STAGES = ['script', 'voice', 'media', 'timeline', 'render', 'done'];
let cur = null; // {id, since, timer, st}

function freshState(job) {
  return {
    stage: {}, // name -> 'active'|'done'|'skip'|'fail'
    voice: { n: 0, cached: 0, chunks: [] },
    render: { rendered: 0, encoded: 0, total: 0 },
    project: job.project,
    loadedProject: false,
    kind: job.kind,
  };
}

function watch(id) {
  if (cur?.timer) clearTimeout(cur.timer);
  cur = { id, since: 0, st: null };
  store.set('job', id);
  $('#run').hidden = false;
  $('#feed').innerHTML = '';
  $('#log').textContent = '';
  $('#chunks').innerHTML = '<li class="muted">Voice lines appear while they are synthesized.</li>';
  $('#scenes').innerHTML = '<p class="muted">Scenes appear once the script is written.</p>';
  $('#player').hidden = true;
  $('#player').removeAttribute('src');
  $('#sheet').hidden = true;
  $('#credits').hidden = true;
  $('#result-actions').hidden = true;
  $('#placeholder').hidden = false;
  $('#ph-text').textContent = 'Starting…';
  $$('#pipeline li').forEach((li) => { li.className = ''; li.style.removeProperty('--p'); });
  $('#bar').style.width = '0%';
  show('create');
  $('#run').scrollIntoView({ behavior: 'smooth', block: 'start' });
  poll();
  loadJobs();
}

async function poll() {
  if (!cur) return;
  const me = cur;
  try {
    const j = await api(`/api/jobs/${me.id}?since=${me.since}`);
    if (me !== cur) return;
    if (!me.st) me.st = freshState(j);
    me.since = j.total;
    me.job = j;
    for (const ev of j.events) apply(me.st, ev, j);
    paint(j, me.st);
    const live = !['done', 'failed', 'cancelled'].includes(j.status);
    if (live) me.timer = setTimeout(poll, 800);
    else { loadJobs(); health(); }
  } catch (err) {
    if (me === cur) me.timer = setTimeout(poll, 2000);
  }
}

function setStage(st, name, state) {
  const i = STAGES.indexOf(name);
  if (state === 'active') STAGES.slice(0, i).forEach((s) => { if (st.stage[s] !== 'skip') st.stage[s] = st.stage[s] === 'fail' ? 'fail' : 'done'; });
  st.stage[name] = state;
}

function feed(ev, cls, html) {
  const li = document.createElement('li');
  li.className = `k-${cls}`;
  const t = new Date(ev.t * 1000);
  li.innerHTML = `<time>${t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</time><div>${html}</div>`;
  const f = $('#feed');
  const stick = f.parentElement.scrollTop + f.parentElement.clientHeight >= f.parentElement.scrollHeight - 30;
  f.appendChild(li);
  if (stick) f.parentElement.scrollTop = f.parentElement.scrollHeight;
}

function apply(st, ev, job) {
  const t = ev.text;
  switch (ev.kind) {
    case 'stage':
      if (t === 'script') setStage(st, 'script', 'active');
      else if (t === 'render' && job.kind === 'render') { ['script', 'voice', 'media', 'timeline'].forEach((s) => (st.stage[s] = 'skip')); st.stage.render = 'active'; }
      else if (t === 'voice') { if (job.kind !== 'create' && job.kind !== 'film') st.stage.script = 'skip'; setStage(st, 'voice', 'active'); }
      else if (job.kind === 'film' && ['media', 'timeline', 'render'].includes(t)) setStage(st, t, 'active');
      else if (t === 'done') { STAGES.forEach((s) => { if (st.stage[s] !== 'skip') st.stage[s] = 'done'; }); }
      feed(ev, 'stage', `<p>${esc((job.kind === 'film' ? { script: 'Directing: research, treatment, script', voice: 'Voicing with your cloned voice', media: 'Building: packages, captures, sound', timeline: 'Reviewing stills and checks', render: 'Rendering', done: 'Finished' } : { script: 'Writing the script', voice: 'Production started', render: 'Rendering', done: 'Finished' })[t] || t)}</p>`);
      break;
    case 'text':
      feed(ev, 'text', `<p>${esc(t)}</p>`);
      break;
    case 'tool':
      feed(ev, 'tool', `<span>${esc(t)}</span>`);
      break;
    case 'result': case 'info':
      feed(ev, ev.kind, `<p>${esc(t)}</p>`);
      break;
    case 'error': {
      feed(ev, 'error', `<p>${esc(t)}</p>`);
      const a = STAGES.find((s) => st.stage[s] === 'active');
      if (a) st.stage[a] = 'fail';
      break;
    }
    case 'project':
      st.stage.script = 'done';
      loadScript(t);
      break;
    case 'film':
      loadScript(t);
      break;
    case 'output':
      st.output = t;
      break;
    case 'log':
      logLine(st, t);
      break;
  }
}

function logLine(st, raw) {
  const t = raw.replace(/^\[vs\]\s*/, '');
  const log = $('#log');
  const stick = log.parentElement.scrollTop + log.parentElement.clientHeight >= log.parentElement.scrollHeight - 30;
  // Remotion progress redraws the same line: collapse consecutive progress lines.
  if (/^(Rendered|Encoded|Bundl|Getting|Copying)/.test(t) && /^(Rendered|Encoded|Bundl|Getting|Copying)/.test(st.lastLog || '')) {
    log.textContent = log.textContent.replace(/[^\n]*\n$/, `${t}\n`);
  } else log.textContent += `${t}\n`;
  st.lastLog = t;
  if (stick) log.parentElement.scrollTop = log.parentElement.scrollHeight;

  let m;
  if (/^building /.test(t)) setStage(st, 'voice', 'active');
  if ((m = t.match(/voice \((\w+)\): (\d+) chunk\(s\), (\d+) cached, (\d+) to synthesize/))) {
    setStage(st, 'voice', 'active');
    st.voice = { engine: m[1], n: +m[2], cached: +m[3], todo: +m[4], chunks: [], started: Date.now() };
    renderChunks(st);
  } else if ((m = t.match(/^\s*\[(\d+)\/(\d+)\]\s+([\d.]+)s\s+(.*)$/))) {
    st.voice.chunks.push({ k: +m[1], n: +m[2], s: +m[3], text: m[4] });
    renderChunks(st);
  } else if (/downloading|music|background|image .*skipped|openverse/i.test(t) && !/^rendering/.test(t)) {
    setStage(st, 'media', 'active');
  } else if ((m = t.match(/timeline: .*\(([\d.]+)s, (\d+) frames\)/))) {
    setStage(st, 'timeline', 'done');
    st.duration = +m[1];
    st.render.total = +m[2];
  } else if (/^rendering /.test(t)) {
    setStage(st, 'render', 'active');
  } else if ((m = t.match(/^Rendered (\d+)\/(\d+)/))) {
    setStage(st, 'render', 'active');
    st.render.rendered = +m[1];
    st.render.total = +m[2];
  } else if ((m = t.match(/^Encoded (\d+)\/(\d+)/))) {
    st.render.encoded = +m[1];
    st.render.total = +m[2];
  } else if (/done in [\d.]+s/.test(t)) {
    st.stage.render = 'done';
    st.render.rendered = st.render.encoded = st.render.total;
  }
}

function renderChunks(st) {
  const v = st.voice;
  const done = v.chunks.length;
  const avg = done ? v.chunks.reduce((a, c) => a + c.s, 0) / done : 0;
  const head = `<li class="muted">${v.n} line(s) · ${v.cached} cached · ${v.todo} to synthesize with the ${v.engine === 'Draft' ? 'macOS draft voice' : 'cloned voice'}${done ? ` · avg ${avg.toFixed(0)}s per line` : ''}</li>`;
  $('#chunks').innerHTML = head + v.chunks.map((c) => `<li class="c"><span class="n">${c.k}/${c.n}</span><span>${esc(c.text)}</span><span class="s">${c.s.toFixed(1)}s</span></li>`).join('');
}

async function loadScript(id) {
  try {
    const d = await api(`/api/projects/${id}`);
    if (d.kind === 'film') { if (typeof renderFilmDocs === 'function') renderFilmDocs(d); if (cur?.st) cur.st.loadedProject = true; return; }
    const p = d.project;
    $('#run-title').textContent = firstTitle(p) || id;
    $('#scenes').innerHTML = (p.scenes || [])
      .map((s, i) => {
        const v = s.visual || {};
        const label = v.title || v.text || v.question || v.code?.split('\n')[0] || (v.screens ? `${v.screens.length} screen(s) on ${v.device || 'device'}` : '') || '';
        return `<div class="scene"><div class="st"><span>#${i + 1}</span><b>${esc(v.type || 'scene')}</b></div><p>${esc(s.say || '— silent —')}</p>${label ? `<div class="vis">${esc(label)}</div>` : ''}</div>`;
      })
      .join('');
    if (cur?.st) cur.st.loadedProject = true;
  } catch {}
}
const firstTitle = (p) => {
  for (const s of p.scenes || []) { const v = s.visual || {}; if (v.title || v.text || v.question) return v.title || v.text || v.question; }
  return p.caption || '';
};

function paint(j, st) {
  if (j.kind !== 'film') $('#run-kind').textContent = { create: 'New video', render: 'Re-render', make: 'Rebuild', install: 'Install skills' }[j.kind] || 'Run';
  if (!st.loadedProject && j.kind !== 'create' && j.kind !== 'install') { st.loadedProject = true; loadScript(j.project); }
  // A film's documents grow while the agent works: refresh them now and then.
  if (j.kind === 'film' && !['done', 'failed', 'cancelled'].includes(j.status) && Date.now() - (st.docsAt || 0) > 15000) { st.docsAt = Date.now(); loadScript(j.project); }
  if (!$('#run-title').dataset.job || $('#run-title').dataset.job !== j.id) { $('#run-title').dataset.job = j.id; $('#run-title').textContent = j.prompt; }
  const el = ((j.ended || Date.now() / 1000) - j.started);
  $('#run-meta').textContent = `${j.project} · ${j.draft ? 'draft' : 'final'} · ${fmtTime(el)}`;
  const badge = $('#run-status');
  badge.textContent = { script: 'writing script', producing: 'producing', waiting: 'waiting for renderer' }[j.status] || j.status;
  badge.className = `badge ${j.status}`;
  $('#cancel').hidden = ['done', 'failed', 'cancelled'].includes(j.status);

  // stage nodes + sub-progress
  const v = st.voice;
  const r = st.render;
  const film = j.kind === 'film';
  const sub = film ? {
    script: 'research · treatment · script', voice: 'cloned narration', media: 'packages · captures · sound',
    timeline: 'stills · self-checks', render: 'frames → MP4', done: 'ready to post',
  } : {
    script: st.stage.script === 'done' ? 'scenes written' : 'agent writes scenes',
    voice: v.n ? `${v.chunks.length + v.cached}/${v.n} lines${v.chunks.length && st.stage.voice === 'active' ? ` · eta ${eta(v)}` : ''}` : 'cloned narration',
    media: 'music · images',
    timeline: st.duration ? `${st.duration.toFixed(1)}s · ${r.total} frames` : 'lip-sync · captions',
    render: r.total ? `${Math.round(((r.rendered + r.encoded) / (2 * r.total)) * 100)}% · ${r.rendered}/${r.total}` : 'React frames → MP4',
    done: j.status === 'done' ? 'ready to post' : 'ready to post',
  };
  $$('#pipeline li').forEach((li) => {
    const s = li.dataset.s;
    li.className = st.stage[s] || '';
    $('em', li).textContent = sub[s];
    if (film) $('b', li).textContent = { script: 'Direct', voice: 'Voice', media: 'Build', timeline: 'Review', render: 'Render', done: 'Done' }[s];
    else $('b', li).textContent = { script: 'Script', voice: 'Voice', media: 'Media', timeline: 'Timeline', render: 'Render', done: 'Done' }[s];
    if (s === 'voice' && st.stage.voice === 'active' && v.todo) li.style.setProperty('--p', `${Math.round((v.chunks.length / v.todo) * 100)}%`);
    if (s === 'render' && st.stage.render === 'active' && r.total) li.style.setProperty('--p', `${Math.round(((r.rendered + r.encoded) / (2 * r.total)) * 100)}%`);
  });
  // overall bar: weight voice heavily (it is the slow part on this machine)
  const W = { script: 8, voice: 55, media: 4, timeline: 3, render: 30 };
  let pct = 0;
  for (const s of Object.keys(W)) {
    if (st.stage[s] === 'done' || st.stage[s] === 'skip') pct += W[s];
    else if (st.stage[s] === 'active') {
      if (s === 'voice' && v.todo) pct += W[s] * (v.chunks.length / v.todo);
      else if (s === 'render' && r.total) pct += W[s] * ((r.rendered + r.encoded) / (2 * r.total));
      else pct += W[s] * 0.15;
    }
  }
  if (j.status === 'done') pct = 100;
  $('#bar').style.width = `${pct}%`;

  const active = STAGES.find((s) => st.stage[s] === 'active');
  $('#ph-text').textContent =
    j.status === 'failed' ? 'Something went wrong — see Activity and Log.' :
    j.status === 'cancelled' ? 'Cancelled.' :
    j.status === 'waiting' ? 'Waiting for the current render to finish…' :
    film && j.status === 'producing' ? { script: 'The agent is researching and directing…', voice: 'Narrating in your voice… the slow part.', media: 'Building the film in code…', timeline: 'Checking stills…', render: 'Rendering frames…' }[active] || 'The engine is working…' :
    { script: 'The agent is writing your script…', voice: 'Narrating in your voice… this is the slow part.', media: 'Fetching music and images…', timeline: 'Building the timeline…', render: 'Rendering frames…' }[active] || 'Working…';

  if (j.status === 'done' && st.output && $('#player').hidden) showResult(j, st);
}
function eta(v) {
  const done = v.chunks.length;
  if (!done) return '…';
  const per = (Date.now() - v.started) / 1000 / done;
  return fmtTime(per * (v.todo - done));
}

async function showResult(j, st) {
  const url = `/files/${st.output}`;
  const name = st.output.split('/').pop();
  $('#placeholder').hidden = true;
  const pl = $('#player');
  pl.src = `${url}?t=${Date.now()}`;
  pl.hidden = false;
  $('#dl').href = url;
  $('#dl').setAttribute('download', name);
  $('#result-actions').hidden = false;
  try {
    const d = await api(`/api/projects/${j.project}`);
    const sheet = d.outputs.find((o) => o.name === name.replace('.mp4', '-sheet.png'));
    if (sheet) { $('#sheet').src = `${sheet.url}?t=${Date.now()}`; $('#sheet').hidden = false; }
    if (d.credits.trim()) { $('#credits').textContent = `Credits\n${d.credits}`; $('#credits').hidden = false; }
  } catch {}
}
$('#cancel').addEventListener('click', async () => { if (cur) { await api(`/api/jobs/${cur.id}/cancel`, { method: 'POST', body: '{}' }); toast('Cancelling…'); } });
$('#to-publish').addEventListener('click', () => { if (cur?.job) { store.set('pubProject', cur.job.project); show('publish'); } });
$$('#ptabs button').forEach((b) =>
  b.addEventListener('click', () => {
    $$('#ptabs button').forEach((x) => x.classList.toggle('on', x === b));
    $$('.pane').forEach((p) => p.classList.toggle('on', p.id === `p-${b.dataset.p}`));
  }),
);

// ---------------------------------------------------------------- library
async function loadLibrary() {
  const list = await api('/api/projects').catch(() => []);
  $('#library').innerHTML = list.length
    ? list
        .map((p) => {
          if (p.kind === 'film') return typeof filmCard === 'function' ? filmCard(p) : '';
          const mp4 = p.outputs.find((o) => o.name.endsWith('.mp4') && !o.name.includes('-draft')) || p.outputs.find((o) => o.name.endsWith('.mp4'));
          return `<article class="pcard" data-id="${p.id}">
            <div class="media">${mp4 ? `<video src="${mp4.url}#t=1" preload="metadata" controls playsinline></video>` : 'not rendered yet'}</div>
            <div class="body">
              <h3>${esc(p.title || p.id)}</h3>
              <div class="tags"><span class="tag">${esc(p.mode)}</span><span class="tag">${esc(p.format)}</span>${p.template ? `<span class="tag">${esc(p.template)}</span>` : ''}<span class="tag">${p.scenes} scenes</span>${p.outputs.filter((o) => o.name.endsWith('.mp4')).map((o) => `<span class="tag">${o.name.includes('-draft') ? 'draft' : 'final'} · ${(o.bytes / 1e6).toFixed(1)} MB</span>`).join('')}</div>
              <div class="acts">
                <button class="ghost" data-a="render" data-draft="1">Draft render</button>
                <button class="ghost" data-a="render">Final render</button>
                <button class="ghost" data-a="make">Rebuild voice</button>
                <button class="ghost" data-a="look">Look…</button>
                ${mp4 ? `<a class="ghost btn" href="${mp4.url}" download>Download</a><button class="ghost" data-a="publish">Publish</button><button class="ghost danger" data-a="delete-output">Delete output</button>` : ''}
              </div>
            </div></article>`;
        })
        .join('')
    : '<p class="muted">No projects yet. Make one on the Create tab.</p>';
}
$('#lib-refresh').addEventListener('click', loadLibrary);
$('#library').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-a]');
  if (!b) return;
  const id = b.closest('.pcard').dataset.id;
  const a = b.dataset.a;
  if (a === 'publish') { store.set('pubProject', id); return show('publish'); }
  if (a === 'look') return openProjectLook(b.closest('.pcard'), id);
  if (a === 'delete-output' && !confirmInline(b)) return;
  try {
    const r = await api(`/api/projects/${id}/${a}`, { method: 'POST', body: JSON.stringify({ draft: !!b.dataset.draft }) });
    if (r.id) watch(r.id);
    else { toast(`Removed ${r.removed} file(s)`); loadLibrary(); }
  } catch (err) { toast(err.message); }
});
// Two-step confirm on the button itself (no browser dialogs).
function confirmInline(b) {
  if (b.dataset.armed) return true;
  b.dataset.armed = '1';
  const old = b.textContent;
  b.textContent = 'Click again to delete';
  setTimeout(() => { delete b.dataset.armed; b.textContent = old; }, 3000);
  return false;
}

// ---------------------------------------------------------------- publish
async function loadPublish() {
  const [list, ch] = await Promise.all([api('/api/projects').catch(() => []), api('/api/channels').catch((e) => ({ error: e.message, channels: [] }))]);
  const rendered = list.filter((p) => p.outputs.some((o) => o.name.endsWith('.mp4')));
  const sel = $('#pub-project');
  sel.innerHTML = rendered
    .flatMap((p) => p.outputs.filter((o) => (p.kind === 'film' ? o.name === `${p.id}.mp4` : o.name.endsWith('.mp4'))).map((o) => `<option value="${p.id}|${o.name.includes('-draft') ? 1 : 0}">${esc(p.title || p.id)} — ${o.name.includes('-draft') ? 'draft' : 'final'}</option>`))
    .join('') || '<option value="">No rendered videos yet</option>';
  const want = store.get('pubProject', '');
  const opt = [...sel.options].find((o) => o.value.startsWith(`${want}|0`)) || [...sel.options].find((o) => o.value.startsWith(`${want}|`));
  if (opt) sel.value = opt.value;
  const n = $('#pub-notice');
  if (ch.error) { n.hidden = false; n.className = 'notice'; n.textContent = ch.error; }
  else n.hidden = true;
  $('#pub-channels').innerHTML = (ch.channels || []).length
    ? ch.channels
        .map((c) => `<label class="chip">${c.picture ? `<img src="${esc(c.picture)}" alt="">` : ''}<input type="checkbox" value="${esc(c.id)}">${esc(c.name || c.identifier)} <span class="muted">${esc(c.identifier || c.providerIdentifier || '')}</span></label>`)
        .join('')
    : '<span class="muted">No channels.</span>';
}
$('.seg[data-name="when"]').addEventListener('change', (e) => { $('#pub-date').hidden = e.detail !== 'schedule'; });
$('#pub-go').addEventListener('click', async () => {
  const [id, draft] = ($('#pub-project').value || '').split('|');
  if (!id) return toast('Render a video first');
  const channels = $$('#pub-channels input:checked').map((i) => i.value);
  if (!channels.length) return toast('Pick at least one channel');
  let when = segVal('when');
  if (when === 'schedule') {
    const d = $('#pub-date').value;
    if (!d) return toast('Pick a date and time');
    when = new Date(d).toISOString();
  }
  const b = $('#pub-go');
  b.disabled = true;
  $('#pub-hint').textContent = 'Uploading to AutoPost…';
  try {
    await api(`/api/projects/${id}/post`, { method: 'POST', body: JSON.stringify({ channels, when, caption: $('#pub-caption').value, draft: draft === '1' }) });
    const n = $('#pub-notice');
    n.hidden = false;
    n.className = 'notice ok';
    n.textContent = when === 'draft' ? 'Draft created in AutoPost. Review and approve it there.' : when === 'now' ? 'Posted.' : `Scheduled for ${new Date(when).toLocaleString()}.`;
    $('#pub-hint').textContent = '';
  } catch (err) {
    $('#pub-hint').textContent = '';
    toast(err.message, 5000);
  } finally {
    b.disabled = false;
  }
});

// ---------------------------------------------------------------- boot
health();
setInterval(health, 8000);
ensureDevices();
loadJobs();
const hashView = (location.hash.match(/^#(create|skills|library|publish|devices)$/) || [])[1];
show(hashView || store.get('view', 'create'));
const hashJob = (location.hash.match(/job=(\w+)/) || [])[1];
const last = hashJob || store.get('job', null);
if (hashJob) watch(hashJob);
else if (last && !hashView && store.get('view', 'create') === 'create') api(`/api/jobs/${last}`).then(() => watch(last)).catch(() => {});


// ---------------------------------------------------------------- writer (coding agent)
let agents = [];
const agentInfo = () => agents.find((a) => a.id === ($('#agent').value || 'claude'));
const agentOk = () => !!agentInfo()?.version;
async function loadAgents() {
  agents = await api('/api/agents').catch(() => []);
  const sel = $('#agent');
  const saved = store.get('agent') || 'claude';
  sel.innerHTML = agents
    .map((a) => `<option value="${a.id}" ${a.version ? '' : 'disabled'}>${esc(a.label)}${a.version ? '' : ' · not installed'}</option>`)
    .join('');
  sel.value = agents.some((a) => a.id === saved && a.version) ? saved : (agents.find((a) => a.version)?.id || 'claude');
  health();
}
$('#agent').addEventListener('change', () => { store.set('agent', $('#agent').value); health(); });
loadAgents();

// ---------------------------------------------------------------- look: palette + style
let looks = null;
const loadLooks = async () => (looks ||= await api('/api/looks').catch(() => ({ palettes: {}, styles: {} })));
const FONT_PREVIEW = { inter: 'Inter, system-ui, sans-serif', manrope: 'Manrope, Inter, system-ui, sans-serif', space: '"Space Grotesk", Inter, sans-serif', fraunces: 'Fraunces, Georgia, "Times New Roman", serif', bebas: '"Bebas Neue", Impact, "Arial Narrow", sans-serif' };

/** A palette + style picker rendered into `el`. `autoSrc()` returns the query for an auto preview, or null. */
function lookPicker(el, { initial = {}, autoSrc = () => null, onChange = () => {} } = {}) {
  const state = { palette: initial.palette ?? '', style: initial.style ?? '', auto: null };
  const swatch = (p) => `<span class="sw" style="background:${p.bg}"><i style="background:${p.surface}"></i><b style="background:${p.accent}"></b><b style="background:${p.accent2}"></b></span>`;
  async function refreshAuto() {
    const q = autoSrc();
    state.auto = null;
    if (q) state.auto = await api(`/api/palette?${q}&mode=${state.palette.startsWith('auto') ? state.palette : 'auto'}`).catch(() => null);
    render();
  }
  function current() {
    const P = looks.palettes;
    if (state.palette.startsWith('auto')) return state.auto;
    return P[state.palette] || null;
  }
  function render() {
    if (!looks) return;
    const P = looks.palettes, S = looks.styles;
    const group = (g) => Object.entries(P).filter(([, p]) => p.group === g)
      .map(([id, p]) => `<button type="button" class="pal ${state.palette === id ? 'on' : ''}" data-pal="${id}" title="${esc(p.label)}">${swatch(p)}<span>${esc(p.label.replace(' (cinematic)', ''))}</span></button>`).join('');
    const autoHint = autoSrc() ? (state.auto ? '' : 'reading screenshots…') : 'pick a product folder or drop screenshots; otherwise the scenes\' images are sampled at build time';
    const a = state.auto;
    const cur = current();
    const st = S[state.style] || null;
    el.innerHTML = `
      <div class="look-row"><span class="look-label">Colours</span>
        <div class="pals">
          <button type="button" class="pal ${state.palette === '' ? 'on' : ''}" data-pal=""><span class="sw any">?</span><span>Writer picks</span></button>
          <button type="button" class="pal auto ${state.palette.startsWith('auto') ? 'on' : ''}" data-pal="auto">${a ? swatch(a) : '<span class="sw any">✦</span>'}<span>From screenshots</span></button>
        </div>
      </div>
      ${state.palette.startsWith('auto') ? `<div class="look-row sub"><span class="look-label"></span><div class="seg small" data-auto>
        ${[['auto', 'Match screens'], ['auto-dark', 'Dark'], ['auto-light', 'Light']].map(([v, l]) => `<button type="button" data-v="${v}" class="${state.palette === v ? 'on' : ''}">${l}</button>`).join('')}
        </div><span class="muted small">${esc(autoHint)}</span></div>` : ''}
      <div class="look-row"><span class="look-label">Dark</span><div class="pals">${group('dark')}</div></div>
      <div class="look-row"><span class="look-label">Light</span><div class="pals">${group('light')}</div></div>
      <div class="look-row"><span class="look-label">Style</span>
        <div class="styles">
          <button type="button" class="sty ${state.style === '' ? 'on' : ''}" data-sty=""><b>Writer picks</b><small>Chosen to fit the topic</small></button>
          ${Object.entries(S).map(([id, x]) => `<button type="button" class="sty ${state.style === id ? 'on' : ''}" data-sty="${id}"><b style="font-family:${FONT_PREVIEW[x.display]};${x.uppercase ? 'text-transform:uppercase;letter-spacing:.04em;' : ''}">${esc(x.label)}</b><small>${esc(x.about)}</small></button>`).join('')}
        </div>
      </div>
      ${cur || st ? `<div class="look-row"><span class="look-label">Preview</span>${preview(cur || P.midnight, st || S.glow)}</div>` : ''}`;
    onChange(summary());
  }
  function preview(p, st) {
    const f = FONT_PREVIEW[st.display] || FONT_PREVIEW.inter;
    const bars = st.letterbox ? '<i class="lb t"></i><i class="lb b"></i>' : '';
    return `<div class="lprev" style="background:${p.bg};color:${p.ink}">
      ${bars}
      <div class="lp-h" style="font-family:${f};font-weight:${st.displayWeight};${st.uppercase ? 'text-transform:uppercase;letter-spacing:.02em;' : 'letter-spacing:-.02em;'}">Ship it <span style="color:${p.accent}">faster</span></div>
      <div class="lp-card" style="background:${p.surface};border-color:${p.bg2}"><span style="background:${p.accent};color:${lum(p.accent) > 0.45 ? '#0a0a0a' : '#fff'}">1</span><em style="color:${p.muted}">Step one, on a card</em><b style="background:${p.accent2}"></b></div>
    </div>`;
  }
  function summary() {
    const P = looks?.palettes || {}, S = looks?.styles || {};
    const pal = state.palette === '' ? 'writer picks colours' : state.palette.startsWith('auto') ? 'colours from screenshots' : P[state.palette]?.label || state.palette;
    const sty = state.style === '' ? 'writer picks style' : S[state.style]?.label || state.style;
    return { text: `${pal} · ${sty}`, palette: current() };
  }
  el.addEventListener('click', (e) => {
    const pb = e.target.closest('[data-pal]');
    const sb = e.target.closest('[data-sty]');
    const ab = e.target.closest('[data-auto] button');
    if (ab) { state.palette = ab.dataset.v; refreshAuto(); return; }
    if (pb) { state.palette = pb.dataset.pal; if (state.palette === 'auto') return refreshAuto(); }
    if (sb) state.style = sb.dataset.sty;
    if (pb || sb) render();
  });
  loadLooks().then(render);
  return {
    refreshAuto: () => (state.palette.startsWith('auto') ? refreshAuto() : null),
    /** Fields for project.json; empty = leave to the writer. */
    value() {
      const v = {};
      if (state.palette.startsWith('auto')) v.palette = state.palette;
      else if (state.palette) { v.theme = state.palette; v.palette = null; }
      if (state.style) v.style = state.style;
      return v;
    },
  };
}
function lum(hex) {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

const composerLook = lookPicker($('#look-body'), {
  autoSrc: () => (prod.folder ? `folder=${encodeURIComponent(prod.folder)}` : null),
  onChange: ({ text, palette }) => {
    $('#look-sum').textContent = text.replace(/^writer picks colours · writer picks style$/, 'The writer picks colours and style');
    $('#look-chip').innerHTML = palette ? `<span class="sw" style="background:${palette.bg}"><i style="background:${palette.surface}"></i><b style="background:${palette.accent}"></b><b style="background:${palette.accent2}"></b></span>` : '';
  },
});
const setLookOpen = (open) => {
  $('#look-body').hidden = !open;
  $('#look-toggle').setAttribute('aria-expanded', String(open));
  store.set('lookOpen', open ? '1' : '');
};
$('#look-toggle').addEventListener('click', () => setLookOpen($('#look-body').hidden));
if (location.hash === '#look' || store.get('lookOpen')) setLookOpen(true);
$('#prod-folder').addEventListener('change', () => setTimeout(() => composerLook.refreshAuto(), 300));

/** Library card: change an existing project's look, then re-render. */
async function openProjectLook(card, id) {
  let box = card.querySelector('.plook');
  if (box) return box.remove();
  const d = await api(`/api/projects/${id}`).catch(() => null);
  const pj = d?.project || {};
  const initial = { palette: typeof pj.palette === 'string' ? pj.palette : pj.theme || '', style: pj.style || '' };
  box = document.createElement('div');
  box.className = 'plook';
  box.innerHTML = `<div class="plook-body"></div><div class="acts"><button class="primary" data-save>Save look</button><button class="ghost" data-save data-render="1">Save + draft render</button><span class="muted small">${typeof pj.palette === 'object' && pj.palette ? 'This project has a hand-written palette; saving replaces it.' : ''}</span></div>`;
  card.querySelector('.body').append(box);
  const pick = lookPicker(box.querySelector('.plook-body'), { initial, autoSrc: () => `project=${encodeURIComponent(id)}` });
  if (initial.palette.startsWith('auto')) pick.refreshAuto();
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-save]');
    if (!b) return;
    e.stopPropagation();
    try {
      const v = pick.value();
      for (const k of ['theme', 'palette', 'style']) if (!(k in v)) v[k] = null;
      await api(`/api/projects/${id}/look`, { method: 'POST', body: JSON.stringify(v) });
      toast('Look saved');
      if (b.dataset.render) {
        const r = await api(`/api/projects/${id}/render`, { method: 'POST', body: JSON.stringify({ draft: true }) });
        if (r.id) watch(r.id);
      }
      box.remove();
    } catch (err) { toast(err.message); }
  });
}

// ---------------------------------------------------------------- voices (cloned voice + Kokoro narrators)
let VOICES = [{ id: 'clone', label: 'Your cloned voice', kind: 'clone' }];
const voiceLabel = (v) => VOICES.find((x) => x.id === (v || 'clone'))?.label || v || 'Your cloned voice';
const voiceOptions = (cur, withDefault) =>
  (withDefault ? `<option value="" ${!cur ? 'selected' : ''}>channel default</option>` : '') +
  VOICES.map((v) => `<option value="${esc(v.id)}" ${v.id === cur ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
let voiceAudio = null;
function playVoice(v) {
  if (voiceAudio) voiceAudio.pause();
  toast('Playing a voice preview (the first one takes a few seconds)');
  voiceAudio = new Audio(`/api/voices/sample?v=${encodeURIComponent(v || 'clone')}`);
  voiceAudio.play().catch(() => toast('Preview not ready, press ▶ again'));
}
(async () => {
  try {
    VOICES = (await api('/api/voices')).voices;
    $('#voice').innerHTML = voiceOptions(store.get('voice', 'clone'));
    if (typeof cal !== 'undefined' && cal.data) renderChans();
  } catch {}
})();
$('#voice').onchange = () => store.set('voice', $('#voice').value);
$('#voice-play').onclick = () => playVoice($('#voice').value);
