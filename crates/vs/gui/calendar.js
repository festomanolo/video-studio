// Calendar: planned videos per channel, the overnight autopilot and the weekly planner.
// Loaded after app.js and shares its globals ($, $$, api, esc, toast, store, fmtTime).
const cal = { data: null, monday: null, filter: store.get('calFilter', '') };
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STATUS = { planned: 'Planned', making: 'Making', ready: 'Ready', failed: 'Failed', skipped: 'Skipped' };
const LENGTHS = { short: '30-60 s', medium: '1.5-3 min', long: '5-8 min', xl: '10-15 min' };
const chanVoice = (c) => c.voice || 'clone';
const chanLength = (c) => c.length || c.options?.length || 'short';
const dayNum = (s) => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
const dayStr = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const chanOf = (id) => cal.data?.channels.find((c) => c.id === id) || { id, name: id, color: '#888' };

async function loadCalendar() {
  try {
    cal.data = await api('/api/calendar');
  } catch (e) {
    $('#cal-grid').innerHTML = `<p class="muted">Calendar unavailable: ${esc(e.message)}</p>`;
    return;
  }
  if (cal.monday == null) {
    const t = dayNum(cal.data.now.date);
    cal.monday = t - (cal.data.now.weekday - 1);
  }
  renderAuto();
  renderChans();
  renderWeek();
}

function renderAuto() {
  const d = cal.data;
  const s = d.settings;
  const est = d.estimate.engines;
  const line = (e, label) => {
    const x = est[e];
    return `<div class="cal-est"><b>${x.perNight}</b><span>${label}<em>${x.minutes} min each · ${x.samples ? `measured over ${x.samples} run${x.samples > 1 ? 's' : ''}` : 'first guess'}</em></span></div>`;
  };
  const agents = ['antigravity', 'claude', 'gemini', 'opencode', 'codex'];
  $('#cal-auto').innerHTML = `
    <div class="cal-auto-h">
      <label class="cal-switch"><input type="checkbox" id="ap-on" ${s.enabled ? 'checked' : ''}><span></span></label>
      <div><b>Autopilot</b> <span class="pill ${s.enabled ? (d.now.inWindow ? 'busy' : 'ok') : ''}">${s.enabled ? (d.now.inWindow ? 'In the window now' : 'Waiting for the window') : 'Off'}</span>
      <div class="muted small">Makes the calendar's videos by itself every night, the next ${s.aheadDays} days first.${d.note ? ` Last: ${esc(d.note)}` : ''}</div></div>
    </div>
    <div class="cal-fields">
      <label>From <input type="time" id="ap-start" value="${esc(s.start)}"></label>
      <label>to <input type="time" id="ap-end" value="${esc(s.end)}"></label>
      <label>Writer <select id="ap-agent">${agents.map((a) => `<option ${a === s.agent ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      <label>Days ahead <input type="number" min="0" max="14" id="ap-ahead" value="${s.aheadDays}"></label>
    </div>
    <div class="cal-fields">
      <label class="cal-check"><input type="checkbox" id="ap-plan" ${s.plan?.enabled ? 'checked' : ''}> Plan next week every</label>
      <select id="ap-planday">${WD.map((w, i) => `<option value="${i + 1}" ${s.plan?.weekday === i + 1 ? 'selected' : ''}>${w}</option>`).join('')}</select>
      <span class="muted small">night${s.plan?.lastWeek ? ` · last planned: week of ${esc(s.plan.lastWeek)}` : ''}${d.planJob ? ' · <b>planning now…</b>' : ''}</span>
    </div>
    <div class="eyebrow" style="margin-top:12px">Videos per night (${Math.round(d.estimate.windowMinutes / 6) / 10} h window)</div>
    <div class="cal-ests">${line('studio', 'Short videos · your voice')}${line('studio-natural', 'Short videos · natural voice')}${line('cinematic', 'Mini documentaries')}</div>
    <p class="muted small">Two videos a day per channel need ${2 * d.channels.length} a night. The Mac has to be awake and plugged in; the server keeps it awake during the window.</p>`;
  const save = async (patch) => {
    try {
      await api('/api/calendar/settings', { method: 'POST', body: JSON.stringify(patch) });
      toast('Autopilot saved');
      loadCalendar();
    } catch (e) {
      toast(e.message);
    }
  };
  $('#ap-on').onchange = (e) => save({ enabled: e.target.checked });
  $('#ap-start').onchange = (e) => save({ start: e.target.value });
  $('#ap-end').onchange = (e) => save({ end: e.target.value });
  $('#ap-agent').onchange = (e) => save({ agent: e.target.value });
  $('#ap-ahead').onchange = (e) => save({ aheadDays: Math.max(0, +e.target.value || 0) });
  $('#ap-plan').onchange = (e) => save({ plan: { enabled: e.target.checked } });
  $('#ap-planday').onchange = (e) => save({ plan: { weekday: +e.target.value } });
}

function renderChans() {
  const d = cal.data;
  const counts = {};
  for (const it of d.items) counts[it.channel] = (counts[it.channel] || 0) + (it.status === 'planned' ? 1 : 0);
  $('#cal-chans').innerHTML = `
    <div class="eyebrow">Channels</div>
    <div class="cal-chips">
      <button class="cal-chip ${cal.filter ? '' : 'on'}" data-ch="">All</button>
      ${d.channels.map((c) => `<button class="cal-chip ${cal.filter === c.id ? 'on' : ''}" data-ch="${esc(c.id)}"><i style="background:${esc(c.color)}"></i>${esc(c.name)}<em>${counts[c.id] || 0} planned</em></button>`).join('')}
    </div>
    ${d.channels.map((c) => `<div class="cal-chan"><i style="background:${esc(c.color)}"></i><div><b>${esc(c.name)}</b> <span class="muted small">${esc(c.account || '')}</span><div class="muted small">${esc(c.engine)} · ${esc(c.mode || '')} · ${c.avatar ? 'your avatar' : 'faceless'} · ${esc(c.language || 'English')} · ${(c.slots || []).map(esc).join(' & ')}</div>
      <div class="cal-cv"><label class="small">Voice <select data-cvoice="${esc(c.id)}">${voiceOptions(chanVoice(c))}</select></label><button type="button" class="ghost small" data-cplay="${esc(c.id)}" title="Listen">▶</button>
      <label class="small">Length <select data-clen="${esc(c.id)}">${Object.entries(LENGTHS).map(([k, v]) => `<option value="${k}" ${k === chanLength(c) ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div></div></div>`).join('')}
    <button class="ghost small" id="cal-chedit">Edit channels</button>`;
  $$('#cal-chans .cal-chip').forEach((b) => (b.onclick = () => { cal.filter = b.dataset.ch; store.set('calFilter', cal.filter); renderChans(); renderWeek(); }));
  $('#cal-chedit').onclick = editChannels;
  $$('#cal-chans [data-cplay]').forEach((b) => (b.onclick = () => playVoice($(`#cal-chans [data-cvoice="${b.dataset.cplay}"]`).value)));
  const save = async (id, patch) => {
    const channels = cal.data.channels.map((c) => (c.id === id ? { ...c, ...patch } : c));
    try {
      await api('/api/calendar/channels', { method: 'POST', body: JSON.stringify({ channels }) });
      toast('Saved: new videos on this channel use it');
      loadCalendar();
    } catch (e) { toast(e.message); }
  };
  $$('#cal-chans [data-cvoice]').forEach((el) => (el.onchange = () => save(el.dataset.cvoice, { voice: el.value })));
  $$('#cal-chans [data-clen]').forEach((el) => (el.onchange = () => save(el.dataset.clen, { length: el.value })));
}

function renderWeek() {
  const d = cal.data;
  const today = dayNum(d.now.date);
  const m = cal.monday;
  $('#cal-week').textContent = `${dayStr(m)} → ${dayStr(m + 6)}`;
  const items = d.items.filter((it) => !cal.filter || it.channel === cal.filter);
  $('#cal-grid').innerHTML = WD.map((w, i) => {
    const day = dayStr(m + i);
    const list = items.filter((it) => it.date === day).sort((a, b) => a.slot.localeCompare(b.slot) || a.channel.localeCompare(b.channel));
    return `<div class="cal-day ${m + i === today ? 'today' : ''} ${m + i < today ? 'past' : ''}">
      <div class="cal-dh"><b>${w}</b><span>${day.slice(5)}</span><button class="linkish" data-add="${day}" title="Add a video">+</button></div>
      ${list.map(itemCard).join('') || '<div class="muted small cal-empty">Nothing planned</div>'}
    </div>`;
  }).join('');
  $$('#cal-grid [data-add]').forEach((b) => (b.onclick = () => editItem({ date: b.dataset.add, channel: cal.filter || d.channels[0]?.id, status: 'planned' })));
  $$('#cal-grid .cal-item').forEach((el) => {
    const it = d.items.find((x) => x.id === el.dataset.id);
    el.querySelector('[data-edit]').onclick = () => editItem(it);
    const mk = el.querySelector('[data-make]');
    if (mk) mk.onclick = () => makeItem(it);
  });
}

function itemCard(it) {
  const c = chanOf(it.channel);
  const out = it.output ? `<a href="/files/${esc(it.output)}" target="_blank" class="linkish">▶ Watch</a>` : '';
  const job = it.status === 'making' && it.job ? `<button class="linkish" onclick="show('create'); watch('${esc(it.job)}')">Follow</button>` : '';
  const eng = (it.engine && it.engine !== c.engine ? ` · ${esc(it.engine)}` : '') +
    (it.length && it.length !== 'short' ? ` · ${esc(LENGTHS[it.length] || it.length)}` : '') +
    (it.voice && it.voice !== chanVoice(c) ? ` · ${esc(voiceLabel(it.voice).split(' · ')[0])}` : '') +
    (it.resume ? ` · voice ${it.nights || 1} night(s) in, continues tonight` : '');
  return `<div class="cal-item s-${esc(it.status)}" data-id="${esc(it.id)}" style="--ch:${esc(c.color)}">
    <div class="cal-ih"><span class="mono">${esc(it.slot)}</span><span class="cal-cn">${esc(c.name)}</span><span class="cal-st">${STATUS[it.status] || esc(it.status)}</span></div>
    <div class="cal-t">${esc(it.topic)}</div>
    ${it.format || eng ? `<div class="muted small">${esc(it.format || '')}${eng}</div>` : ''}
    ${(it.status === 'failed' || it.retryAfter) && it.error ? `<div class="cal-err small" title="${esc(it.error)}">${esc(it.error).slice(0, 90)}</div>` : ''}
    <div class="cal-ia">${out}${job}<button class="linkish" data-edit>Edit</button>${it.status !== 'making' ? `<button class="linkish" data-make>${it.status === 'planned' ? 'Make now' : 'Remake'}</button>` : ''}</div>
  </div>`;
}

async function makeItem(it) {
  try {
    const r = await api(`/api/calendar/items/${it.id}/make`, { method: 'POST', body: '{}' });
    toast('Started: it shows on the Create tab');
    if (typeof watch === 'function') watch(r.job);
    loadCalendar();
  } catch (e) {
    toast(e.message);
  }
}

function editItem(it) {
  const d = cal.data;
  const dlg = $('#cal-dlg');
  const isNew = !it.id;
  const engines = ['', 'studio', 'cinematic', 'explainer2', 'bang', 'lemo'];
  dlg.innerHTML = `<form method="dialog" class="cal-form">
    <h2>${isNew ? 'Add a video' : 'Edit video'}</h2>
    <div class="cal-fields">
      <label>Channel <select name="channel">${d.channels.map((c) => `<option value="${esc(c.id)}" ${c.id === it.channel ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label>Date <input type="date" name="date" value="${esc(it.date || d.now.date)}" required></label>
      <label>Time <input type="time" name="slot" value="${esc(it.slot || chanOf(it.channel).slots?.[0] || '07:30')}" required></label>
      <label>Status <select name="status">${Object.keys(STATUS).map((s) => `<option ${s === (it.status || 'planned') ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    </div>
    <label>Topic <input name="topic" value="${esc(it.topic || '')}" required placeholder="e.g. How tap-to-pay works"></label>
    <label>Hook (first line, under 3 s) <input name="hook" value="${esc(it.hook || '')}"></label>
    <label>Facts the video may use (no other numbers will be used) <textarea name="facts" rows="4">${esc(it.facts || '')}</textarea></label>
    <div class="cal-fields">
      <label>Format <input name="format" value="${esc(it.format || '')}" placeholder="quiz, jokes, mini documentary…"></label>
      <label>Engine <select name="engine">${engines.map((e) => `<option value="${e}" ${e === (it.engine || '') ? 'selected' : ''}>${e || 'channel default'}</option>`).join('')}</select></label>
      <label>Mode <select name="mode">${['', 'explainer', 'trend'].map((m) => `<option value="${m}" ${m === (it.mode || '') ? 'selected' : ''}>${m || 'channel default'}</option>`).join('')}</select></label>
    </div>
    <div class="cal-fields">
      <label>Length <select name="length"><option value="">channel default</option>${Object.entries(LENGTHS).map(([k, v]) => `<option value="${k}" ${k === it.length ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Voice <select name="voice">${voiceOptions(it.voice || '', true)}</select></label>
    </div>
    <p class="muted small">Long videos in your cloned voice take more than one night: the voice pauses at the end of the window, keeps every finished line and carries on the next night. Natural voices are about 5× faster.</p>
    <label>Notes for the writer <input name="notes" value="${esc(it.notes || '')}"></label>
    <div class="go">${isNew ? '' : '<button type="button" class="ghost" data-del>Delete</button>'}<span class="hint"></span><button type="button" class="ghost" data-cancel>Cancel</button><button class="primary" data-save>Save</button></div>
  </form>`;
  dlg.showModal();
  dlg.querySelector('[data-cancel]').onclick = () => dlg.close();
  const del = dlg.querySelector('[data-del]');
  if (del) del.onclick = async () => {
    if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Click again to delete'; return; }
    try { await api(`/api/calendar/items/${it.id}/delete`, { method: 'POST', body: '{}' }); dlg.close(); loadCalendar(); } catch (e) { toast(e.message); }
  };
  dlg.querySelector('form').onsubmit = async (ev) => {
    ev.preventDefault();
    const body = Object.fromEntries(new FormData(ev.target).entries());
    try {
      await api(isNew ? '/api/calendar/items' : `/api/calendar/items/${it.id}/update`, { method: 'POST', body: JSON.stringify(body) });
      dlg.close();
      loadCalendar();
    } catch (e) {
      dlg.querySelector('.hint').textContent = e.message;
    }
  };
}

function editChannels() {
  const dlg = $('#cal-dlg');
  dlg.innerHTML = `<form method="dialog" class="cal-form wide">
    <h2>Channels</h2>
    <p class="muted small">One object per channel: <span class="mono">id, name, color, account, engine (studio | cinematic …), mode (explainer | trend), avatar, voice ("clone" | "kokoro:af_heart" …), length (short | medium | long | xl), format, language, agent, slots ["HH:MM"], brief</span> (rules for every video), <span class="mono">formats</span> and <span class="mono">weekly</span> (rules for the weekly planner).</p>
    <textarea name="json" rows="22" class="mono" spellcheck="false">${esc(JSON.stringify(cal.data.channels, null, 2))}</textarea>
    <div class="go"><span class="hint"></span><button type="button" class="ghost" data-cancel>Cancel</button><button class="primary">Save channels</button></div>
  </form>`;
  dlg.showModal();
  dlg.querySelector('[data-cancel]').onclick = () => dlg.close();
  dlg.querySelector('form').onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      const channels = JSON.parse(ev.target.json.value);
      await api('/api/calendar/channels', { method: 'POST', body: JSON.stringify({ channels }) });
      dlg.close();
      loadCalendar();
    } catch (e) {
      dlg.querySelector('.hint').textContent = e.message;
    }
  };
}

$('#cal-prev').onclick = () => { cal.monday -= 7; renderWeek(); };
$('#cal-next').onclick = () => { cal.monday += 7; renderWeek(); };
$('#cal-today').onclick = () => { cal.monday = null; loadCalendar(); };
$('#cal-add').onclick = () => cal.data && editItem({ channel: cal.filter || cal.data.channels[0]?.id, status: 'planned' });
$('#cal-plan').onclick = async () => {
  try {
    const r = await api('/api/calendar/plan', { method: 'POST', body: JSON.stringify({ week: cal.data?.nextWeek }) });
    toast('Planning next week: follow it on the Create tab');
    if (typeof watch === 'function') watch(r.job);
  } catch (e) {
    toast(e.message);
  }
};
setInterval(() => $('#view-calendar').classList.contains('on') && !$('#cal-dlg').open && loadCalendar(), 20000);
if (store.get('view') === 'calendar') loadCalendar();
