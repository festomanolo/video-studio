// Skills: engines (specific) + craft layers (general) from skills.json, the Lemo style browser and
// the Shotcraft shot-card browser. Loaded after app.js and shares its globals ($, api, esc, store...).
let skillCat = null;
const engSel = {
  id: store.get('engine', 'studio'),
  opts: store.get('engineOpts', {}), // engine id -> { key: value }
  layers: store.get('engineLayers', {}), // engine id -> [layer ids] (absent: the registry's defaults)
};
const saveEng = () => { store.set('engine', engSel.id); store.set('engineOpts', engSel.opts); store.set('engineLayers', engSel.layers); };
const curEngine = () => skillCat?.engines.find((e) => e.id === engSel.id) || skillCat?.engines[0];
const optsOf = (id) => (engSel.opts[id] ||= {});
const FORMAT_LABEL = { vertical: '9:16', landscape: '16:9', square: '1:1' };
const ENGINE_ICON = { studio: '◐', cinematic: '◎', shotcraft: '▣', explainer2: '✶', bang: '✺', lemo: '❖' };

async function loadSkills(force) {
  if (skillCat && !force) return skillCat;
  skillCat = await api('/api/skills').catch((e) => { toast(`skills.json: ${e.message}`); return { engines: [], layers: [], repos: [], lemoStyles: [], shotCards: [] }; });
  if (!skillCat.engines.some((e) => e.id === engSel.id)) engSel.id = 'studio';
  return skillCat;
}

function sourceBadge(src) {
  if (!src) return '<span class="tag">this repo</span>';
  return `<span class="tag ${src.nc ? 'warn' : ''}" title="${esc(src.use || '')}">${esc(src.license)}</span>`;
}

// ---------------------------------------------------------------- Create tab: engine picker
function renderEngines() {
  const cat = skillCat;
  if (!cat) return;
  $('#engines').innerHTML = cat.engines
    .map((e) => {
      const off = !e.installed;
      return `<button type="button" class="eng ${e.id === engSel.id ? 'on' : ''} ${off ? 'off' : ''}" data-eng="${e.id}" title="${esc(e.tagline)}">
        <span class="eng-i">${ENGINE_ICON[e.id] || '•'}</span>
        <span class="eng-t"><b>${esc(e.label)}</b><em>${esc(e.category)}</em></span>
        ${off ? '<span class="eng-x">not installed</span>' : !e.depsOk ? '<span class="eng-x">tools missing</span>' : ''}
      </button>`;
    })
    .join('');
  suggestEngine();
  applyEngine();
}

/** Ring the engine whose keywords match the prompt (a hint; nothing switches by itself). */
function suggestEngine() {
  if (!skillCat) return;
  const text = $('#prompt').value.toLowerCase();
  let best = null;
  let score = 0;
  for (const e of skillCat.engines) {
    const s = (e.for || []).reduce((n, k) => n + (text.includes(k.toLowerCase()) ? k.length : 0), 0);
    if (s > score) { score = s; best = e; }
  }
  $$('#engines .eng').forEach((b) => b.classList.toggle('hint', !!best && b.dataset.eng === best.id && best.id !== engSel.id));
  $('#eng-hint').textContent = best && best.id !== engSel.id ? `Suggested for this prompt: ${best.label}` : (curEngine()?.tagline || '');
}

function applyEngine() {
  const e = curEngine();
  if (!e) return;
  const studio = e.id === 'studio';
  $$('.studio-only').forEach((el) => (el.hidden = !studio));
  // formats / languages this engine supports
  $$('.seg[data-name="format"] button').forEach((b) => { b.disabled = !e.formats.includes(b.dataset.v); });
  if (!e.formats.includes(segVal('format'))) setSeg('format', e.formats[0]);
  $$('.seg[data-name="language"] .lang-extra').forEach((b) => (b.hidden = !e.languages.includes(b.dataset.v)));
  if (!e.languages.includes(segVal('language'))) setSeg('language', 'English');
  renderEngineOpts(e);
  renderLayers(e);
  $('#hint').textContent = studio
    ? 'An AI agent writes the script, then your cloned voice, visuals and render run here.'
    : `${agentInfo()?.label || 'The agent'} runs the whole ${e.label} pipeline in films/<id>/ with your cloned voice. ${e.depsOk ? '' : 'Install its tools on the Skills tab first.'}`;
  $('#go').textContent = studio ? 'Make video' : `Make with ${e.label.split(' · ').pop()}`;
}

function setSeg(name, v) {
  const seg = $(`.seg[data-name="${name}"]`);
  const b = seg && $(`button[data-v="${v}"]`, seg);
  if (b) $$('button', seg).forEach((x) => x.classList.toggle('on', x === b));
}

function renderEngineOpts(e) {
  const box = $('#eng-opts');
  const opts = e.options || [];
  box.hidden = !opts.length && !e.source;
  const o = optsOf(e.id);
  const rows = opts
    .filter((op) => !op.show || Object.entries(op.show).every(([k, v]) => (o[k] ?? defaultOf(e, k)) === v))
    .map((op) => {
      const val = o[op.key] ?? op.default;
      if (op.type === 'seg')
        return `<div class="opt"><span>${esc(op.label)}</span><div class="seg wrap small eseg" data-key="${op.key}">${op.choices.map(([v, l]) => `<button type="button" data-v="${esc(v)}" class="${v === val ? 'on' : ''}">${esc(l)}</button>`).join('')}</div></div>`;
      if (op.type === 'text')
        return `<label class="opt wide"><span>${esc(op.label)}</span><input type="text" class="etext" data-key="${op.key}" value="${esc(val || '')}" placeholder="${esc(op.placeholder || '')}"></label>`;
      if (op.type === 'lemo-style') {
        const st = skillCat.lemoStyles.find((s) => s.slug === val);
        return `<div class="opt wide"><span>${esc(op.label)}</span><div class="pickrow">${st ? `${st.poster ? `<img src="${st.poster}" alt="">` : ''}<b>${esc(st.name)}</b><span class="muted">${esc(st.category)}</span>` : '<b>Writer picks</b><span class="muted">the style that fits the topic best</span>'}<button type="button" class="ghost small" data-goto="lemo">Browse 99 styles…</button>${st ? '<button type="button" class="ghost small" data-clear="style">Let the writer pick</button>' : ''}</div></div>`;
      }
      if (op.type === 'cards') {
        const picked = o.cards || [];
        return `<div class="opt wide"><span>${esc(op.label)}</span><div class="pickrow">${picked.length ? picked.map((c) => `<span class="chip sm">${esc(c)}</span>`).join('') : '<span class="muted">none: the writer picks by energy curve</span>'}<button type="button" class="ghost small" data-goto="cards">Browse 124 cards…</button></div></div>`;
      }
      return '';
    });
  const src = e.source ? `<div class="eng-src">${sourceBadge(e.source)}<span class="muted">${esc(e.source.by)} · ${esc(e.source.use)}</span></div>` : '';
  box.innerHTML = `<div class="eng-opts-h"><b>${esc(e.label)}</b><span class="muted">${esc(e.tagline)}</span></div>${src}${rows.length ? `<div class="opts">${rows.join('')}</div>` : ''}`;
}
const defaultOf = (e, key) => (e.options || []).find((o) => o.key === key)?.default;

function layersFor(e) {
  const saved = engSel.layers[e.id];
  return skillCat.layers.filter((l) => l.applies.includes(e.id)).map((l) => ({ ...l, active: saved ? saved.includes(l.id) : l.on.includes(e.id) }));
}

function renderLayers(e) {
  const ls = layersFor(e);
  const box = $('#layers');
  box.hidden = !ls.length;
  box.innerHTML = `<div class="layers-h"><span class="eyebrow">Craft layers</span><span class="muted">General skills that stack on ${esc(e.label)}. Click to toggle.</span></div><div class="chips">${ls
    .map((l) => `<button type="button" class="chip layer ${l.active ? 'on' : ''} ${l.installed ? '' : 'off'}" data-layer="${l.id}" title="${esc(l.summary)}"><i></i>${esc(l.label)} <span class="muted">· ${esc(l.from)}</span></button>`)
    .join('')}</div>`;
}

$('#engines').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-eng]');
  if (!b) return;
  const e = skillCat.engines.find((x) => x.id === b.dataset.eng);
  if (!e.installed) { toast(`${e.label} is not installed: press Install on the Skills tab`); return show('skills'); }
  engSel.id = e.id;
  saveEng();
  renderEngines();
});
$('#eng-all').addEventListener('click', () => show('skills'));
$('#prompt').addEventListener('input', () => { clearTimeout(suggestEngine.t); suggestEngine.t = setTimeout(suggestEngine, 250); });
$('#eng-opts').addEventListener('click', (ev) => {
  const e = curEngine();
  const sb = ev.target.closest('.eseg button');
  if (sb) {
    const key = sb.closest('.eseg').dataset.key;
    optsOf(e.id)[key] = sb.dataset.v;
    saveEng();
    return renderEngineOpts(e);
  }
  const g = ev.target.closest('[data-goto]');
  if (g) { show('skills'); return setTimeout(() => $(g.dataset.goto === 'lemo' ? '#lemo-h' : '#cards-h').scrollIntoView({ behavior: 'smooth' }), 60); }
  const c = ev.target.closest('[data-clear]');
  if (c) { delete optsOf(e.id)[c.dataset.clear]; saveEng(); renderEngineOpts(e); }
});
$('#eng-opts').addEventListener('input', (ev) => {
  const t = ev.target.closest('.etext');
  if (t) { optsOf(curEngine().id)[t.dataset.key] = t.value; saveEng(); }
});
$('#layers').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-layer]');
  if (!b) return;
  const e = curEngine();
  const now = layersFor(e).filter((l) => l.active).map((l) => l.id);
  const id = b.dataset.layer;
  engSel.layers[e.id] = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
  saveEng();
  renderLayers(e);
});

/** Extra fields for POST /api/jobs (app.js merges them into the body). */
function engineBody() {
  const e = curEngine();
  if (!e) return {};
  const o = { ...optsOf(e.id) };
  for (const op of e.options || []) if (o[op.key] === undefined && op.default !== undefined) o[op.key] = op.default;
  return { engine: e.id, options: o, layers: layersFor(e).filter((l) => l.active).map((l) => l.id) };
}
const engineLabel = (id) => skillCat?.engines.find((e) => e.id === id)?.label || id;

// ---------------------------------------------------------------- Skills tab
async function loadSkillsView() {
  await loadSkills(true);
  renderEngines();
  const cat = skillCat;
  $('#sk-engines').innerHTML = cat.engines
    .map((e) => {
      const layers = cat.layers.filter((l) => l.applies.includes(e.id));
      const opts = (e.options || []).map((o) => o.label).join(' · ');
      return `<article class="card skcard" data-eng="${e.id}">
        <div class="sk-top"><span class="eng-i big">${ENGINE_ICON[e.id] || '•'}</span><div><h3>${esc(e.label)}</h3><div class="muted">${esc(e.category)}</div></div>
          <span class="badge ${e.installed ? (e.depsOk ? 'done' : 'waiting') : 'failed'}">${e.installed ? (e.depsOk ? 'ready' : 'tools missing') : 'not installed'}</span></div>
        <p>${esc(e.tagline)}</p>
        <div class="tags">${sourceBadge(e.source)}${e.formats.map((f) => `<span class="tag">${FORMAT_LABEL[f]}</span>`).join('')}<span class="tag">${e.output === 'films' ? 'films/<id>' : 'projects/<id>'}</span></div>
        ${e.source?.nc ? `<p class="notice small">${esc(e.source.use)}</p>` : ''}
        <p class="muted small">Best for: ${esc((e.for || []).slice(0, 8).join(', '))}${opts ? `<br>Options: ${esc(opts)}` : ''}${layers.length ? `<br>Layers: ${esc(layers.map((l) => l.label).join(', '))}` : ''}</p>
        ${e.deps && !e.depsOk ? `<p class="muted small mono">${esc(e.deps.label)}</p>` : ''}
        <div class="acts">
          ${e.installed ? `<button class="primary small" data-use="${e.id}">Use</button>` : `<button class="primary small" data-install="sync">Install</button>`}
          ${e.installed && e.deps && !e.depsOk ? `<button class="ghost small" data-deps="${e.id}">Install tools</button>` : ''}
          ${e.id === 'shotcraft' && e.installed ? '<button class="ghost small" data-deps="workbench">Install workbench</button>' : ''}
          ${e.id === 'lemo' && e.installed ? '<button class="ghost small" data-deps="lemo" data-extra="voice">+ speech check</button>' : ''}
          ${e.source?.url ? `<a class="ghost btn small" href="${esc(e.source.url)}" target="_blank" rel="noopener">GitHub</a>` : ''}
        </div></article>`;
    })
    .join('');
  $('#sk-layers').innerHTML = cat.layers
    .map((l) => `<div class="sk-layer"><div><b>${esc(l.label)}</b> <span class="muted">from ${esc(l.from)}</span> ${l.installed ? '' : '<span class="tag warn">not installed</span>'}<p class="muted">${esc(l.summary)}</p></div>
      <div class="chips">${l.applies.map((id) => `<span class="chip sm ${l.on.includes(id) ? 'on' : ''}" title="${l.on.includes(id) ? 'on by default' : 'off by default'}">${esc(engineLabel(id))}</span>`).join('')}</div></div>`)
    .join('');
  renderLemo();
  renderCards();
}

$('#sk-engines').addEventListener('click', async (ev) => {
  const use = ev.target.closest('[data-use]');
  if (use) { engSel.id = use.dataset.use; saveEng(); renderEngines(); return show('create'); }
  const ins = ev.target.closest('[data-install]');
  const deps = ev.target.closest('[data-deps]');
  if (!ins && !deps) return;
  const body = ins ? { what: 'sync' } : { what: 'deps', engine: deps.dataset.deps, extra: deps.dataset.extra ? [deps.dataset.extra] : [] };
  try {
    const { id } = await api('/api/skills/install', { method: 'POST', body: JSON.stringify(body) });
    toast('Installing… progress is in the run view');
    watch(id);
  } catch (err) { toast(err.message); }
});
$('#sk-update').addEventListener('click', async () => {
  try { const { id } = await api('/api/skills/install', { method: 'POST', body: JSON.stringify({ what: 'update' }) }); watch(id); } catch (err) { toast(err.message); }
});
$('#sk-refresh').addEventListener('click', loadSkillsView);

// Lemo styles
function renderLemo() {
  const all = skillCat.lemoStyles || [];
  const cats = [...new Set(all.map((s) => s.category))];
  const sel = $('#lemo-cat');
  if (sel.options.length <= 1) sel.innerHTML += cats.map((c) => `<option>${esc(c)}</option>`).join('');
  const q = $('#lemo-q').value.toLowerCase().trim();
  const c = sel.value;
  const pick = optsOf('lemo').style;
  const list = all.filter((s) => (!c || s.category === c) && (!q || `${s.name} ${s.cn} ${s.category} ${s.line} ${(s.uses || []).join(' ')} ${s.slug}`.toLowerCase().includes(q)));
  $('#lemo-count').textContent = `· ${all.length}`;
  $('#lemo-pick').textContent = pick ? `Picked: ${all.find((s) => s.slug === pick)?.name || pick}` : 'Click one to use it in the Styled film engine';
  $('#lemo-grid').innerHTML = list.length
    ? list
        .map((s) => `<button type="button" class="lemo ${s.slug === pick ? 'on' : ''} ${s.blocked ? 'off' : ''}" data-slug="${s.slug}" title="${esc(s.blocked ? `Unavailable: ${s.blocked}` : s.line)}">
          <div class="lp">${s.poster ? `<img loading="lazy" src="${s.poster}" alt="">` : ''}<span class="num">${esc(s.num)}</span></div>
          <b>${esc(s.name)}</b><span class="muted">${esc(s.category)}</span><em>${esc((s.uses || []).join(' · '))}</em></button>`)
        .join('')
    : `<p class="muted">${all.length ? 'No style matches.' : 'Install Lemo-Opuscar to browse its styles.'}</p>`;
}
$('#lemo-q').addEventListener('input', renderLemo);
$('#lemo-cat').addEventListener('change', renderLemo);
$('#lemo-grid').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-slug]');
  if (!b) return;
  const s = skillCat.lemoStyles.find((x) => x.slug === b.dataset.slug);
  if (s.blocked) return toast(`${s.name}: ${s.blocked}`);
  const o = optsOf('lemo');
  o.style = o.style === s.slug ? undefined : s.slug;
  engSel.id = 'lemo';
  saveEng();
  renderLemo();
  renderEngines();
  toast(o.style ? `${s.name} picked: the Styled film engine is selected on Create` : 'Style cleared: the writer picks');
});

// Shotcraft shot cards
function renderCards() {
  const all = skillCat.shotCards || [];
  const groups = [...new Set(all.map((c) => c.group).filter(Boolean))];
  const sel = $('#cards-group');
  if (sel.options.length <= 1) sel.innerHTML += groups.map((g) => `<option>${esc(g)}</option>`).join('');
  const q = $('#cards-q').value.toLowerCase().trim();
  const g = sel.value;
  const picked = optsOf('shotcraft').cards || [];
  const list = all.filter((c) => (!g || c.group === g) && (!q || `${c.name} ${c.summary} ${c.use} ${c.styles.map((s) => s.key).join(' ')}`.toLowerCase().includes(q)));
  $('#cards-count').textContent = `· ${all.length} cards`;
  $('#cards-pick').textContent = picked.length ? `${picked.length} picked for Product promo` : 'Click to pick cards for the Product promo engine · hover to preview';
  $('#cards-clear').hidden = !picked.length;
  $('#cards-grid').innerHTML = list.length
    ? list
        .map((c) => {
          const m = c.styles.find((s) => s.media)?.media;
          return `<button type="button" class="scard ${picked.includes(c.name) ? 'on' : ''}" data-card="${esc(c.name)}">
            <div class="sv">${m ? `<video muted loop playsinline preload="none" data-src="${esc(m)}"></video>` : ''}<span class="tag">${esc(c.group)}</span></div>
            <b>${esc(c.name)}</b><span class="muted">${esc(c.duration || '')}${c.styles.length > 1 ? ` · ${c.styles.length} variants` : ''}</span><em>${esc(c.summary)}</em></button>`;
        })
        .join('')
    : `<p class="muted">${all.length ? 'No card matches.' : 'Install Shotcraft to browse its shot cards.'}</p>`;
}
$('#cards-q').addEventListener('input', renderCards);
$('#cards-group').addEventListener('change', renderCards);
$('#cards-clear').addEventListener('click', () => { optsOf('shotcraft').cards = []; saveEng(); renderCards(); renderEngines(); });
$('#cards-grid').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-card]');
  if (!b) return;
  const o = optsOf('shotcraft');
  const cur = o.cards || [];
  o.cards = cur.includes(b.dataset.card) ? cur.filter((x) => x !== b.dataset.card) : [...cur, b.dataset.card];
  engSel.id = 'shotcraft';
  saveEng();
  renderCards();
  renderEngines();
});
// Previews stream from the public Shotcraft gallery, only while hovered.
$('#cards-grid').addEventListener('mouseover', (ev) => {
  const v = ev.target.closest('.scard')?.querySelector('video');
  if (v && !v.src) v.src = v.dataset.src;
  if (v) v.play().catch(() => {});
});
$('#cards-grid').addEventListener('mouseout', (ev) => {
  const card = ev.target.closest('.scard');
  if (card && !card.contains(ev.relatedTarget)) card.querySelector('video')?.pause();
});

// ---------------------------------------------------------------- films in the run view + library
/** Script pane for a film: the agent's own documents (treatment, brief, notes, narration). */
function renderFilmDocs(d) {
  const docs = d.docs || [];
  $('#scenes').innerHTML = docs.length
    ? docs.map((x) => `<details class="doc" ${x.name.match(/TREATMENT|BRIEF/) ? 'open' : ''}><summary>${esc(x.name)}</summary><pre>${esc(x.text)}</pre></details>`).join('')
    : '<p class="muted">The agent\'s treatment, brief and narration appear here once written (refresh with the Script tab).</p>';
  if (d.film?.engine) $('#run-kind').textContent = engineLabel(d.film.engine);
}

function filmCard(p) {
  const mp4 = p.outputs.find((o) => o.name === `${p.id}.mp4`) || p.outputs.find((o) => o.name.endsWith('.mp4'));
  const vids = p.outputs.filter((o) => o.name.endsWith('.mp4'));
  return `<article class="pcard film" data-id="${p.id}" data-film="1">
    <div class="media">${mp4 ? `<video src="${mp4.url}#t=1" preload="metadata" controls playsinline></video>` : 'not rendered yet'}</div>
    <div class="body">
      <h3>${esc(p.title || p.id)}</h3>
      <div class="tags"><span class="tag eng-tag">${ENGINE_ICON[p.engine] || '•'} ${esc(engineLabel(p.engine))}</span>${p.format ? `<span class="tag">${esc(FORMAT_LABEL[p.format] || p.format)}</span>` : ''}${vids.map((o) => `<span class="tag">${esc(o.name.replace(`${p.id}`, '').replace('.mp4', '') || 'final')} · ${(o.bytes / 1e6).toFixed(1)} MB</span>`).join('')}</div>
      <div class="acts">
        <button class="ghost" data-fa="revise">Revise…</button>
        ${p.workbench ? '<button class="ghost" data-fa="workbench">Motion Workbench</button>' : ''}
        ${mp4 ? `<a class="ghost btn" href="${mp4.url}" download>Download</a><button class="ghost" data-a="publish">Publish</button><button class="ghost danger" data-fa="delete-output">Delete output</button>` : ''}
      </div>
      <form class="revise" hidden><textarea rows="3" placeholder="What should change? e.g. slower opening, swap the music, fix the typo at 0:42"></textarea><div class="acts"><button class="primary small" type="submit">Revise with ${esc(agentInfo()?.label || 'the agent')}</button><button class="ghost small" type="button" data-fa="cancel-revise">Cancel</button></div></form>
    </div></article>`;
}

$('#library').addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-fa]');
  if (!b) return;
  ev.stopPropagation();
  const card = b.closest('.pcard');
  const id = card.dataset.id;
  const a = b.dataset.fa;
  if (a === 'revise') { $('.revise', card).hidden = false; return $('.revise textarea', card).focus(); }
  if (a === 'cancel-revise') { $('.revise', card).hidden = true; return; }
  if (a === 'delete-output' && !confirmInline(b)) return;
  try {
    const r = await api(`/api/films/${id}/${a}`, { method: 'POST', body: '{}' });
    if (a === 'workbench') { toast('Workbench starting on localhost:5198…'); setTimeout(() => window.open(r.url, '_blank', 'noopener'), 2500); }
    else { toast(`Removed ${r.removed} file(s)`); loadLibrary(); }
  } catch (err) { toast(err.message); }
}, true);
$('#library').addEventListener('submit', async (ev) => {
  const f = ev.target.closest('form.revise');
  if (!f) return;
  ev.preventDefault();
  const id = f.closest('.pcard').dataset.id;
  const prompt = $('textarea', f).value.trim();
  if (!prompt) return;
  try {
    const { id: job } = await api(`/api/films/${id}/revise`, { method: 'POST', body: JSON.stringify({ prompt, agent: $('#agent').value || 'claude', quality: segVal('quality') }) });
    watch(job);
  } catch (err) { toast(err.message); }
});

loadSkills().then(renderEngines);
if ($('#view-skills').classList.contains('on')) loadSkillsView();
