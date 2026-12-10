import { parseEntry, dayLabel } from '/parse.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- 专属链接里的密钥 ----
const urlKey = new URLSearchParams(location.search).get('k');
if (urlKey) localStorage.setItem('key', urlKey);
const KEY = urlKey || localStorage.getItem('key');
if (KEY && !urlKey) history.replaceState(null, '', `/?k=${encodeURIComponent(KEY)}`);

let state = null;
let me = localStorage.getItem('me');
let owner = me || 'both';
let ownerTouched = false;

async function api(path, method = 'GET', body) {
  const res = await fetch(path, {
    method,
    headers: { 'x-key': KEY, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(res.status === 401 ? '链接里的密钥不对' : `出错了（${res.status}）`);
  return res.json();
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

const nameOf = (who) => (who === 'both' ? '一起' : state.settings.names[who]);
const other = () => (me === 'a' ? 'b' : 'a');

function renderOwner() {
  const order = me ? [me, other(), 'both'] : ['a', 'b', 'both'];
  $('owner').innerHTML = order.map((w) =>
    `<button type="button" role="radio" aria-checked="${w === owner}" data-owner="${w}"><span class="dot ${w === 'both' ? '' : w}"></span>${esc(nameOf(w))}</button>`).join('');
}

function renderHeader() {
  const t = state.today;
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(Date.UTC(t.y, t.m - 1, t.d)).getUTCDay()];
  $('today').textContent = `${t.m}月${t.d}日 ${wd}`;
  $('who').innerHTML = me ? `<span class="dot ${me}"></span>${esc(nameOf(me))}` : '我是谁';
}

function itemHtml(i) {
  return `<div class="item${i.done ? ' done' : ''}" data-id="${esc(i.id)}">
    <button class="check" aria-label="${i.done ? '恢复' : '完成'}：${esc(i.title)}">${i.done ? '✓' : ''}</button>
    <span class="dot ${i.owner === 'both' ? '' : i.owner}" title="${esc(nameOf(i.owner))}"></span>
    <div class="body">${i.time ? `<span class="time">${esc(i.time)}</span>` : ''}${esc(i.title)}</div>
    <button class="del" aria-label="删除：${esc(i.title)}">×</button>
  </div>`;
}

function renderList() {
  const t = state.today;
  const todayStr = `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`;
  const byTime = (a, b) => (!!b.time - !!a.time) || (a.time || '').localeCompare(b.time || '') || a.created_at.localeCompare(b.created_at);
  const groups = new Map();
  const push = (key, label, item, cls = '') => {
    if (!groups.has(key)) groups.set(key, { label, cls, items: [] });
    groups.get(key).items.push(item);
  };
  const sorted = [...state.items].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || byTime(a, b));
  for (const i of sorted) {
    if (i.date && i.date < todayStr) { if (!i.done) push('0late', '已经过期', i, 'late'); }
    else if (i.date) push('1' + i.date, dayLabel(i.date, t), i);
    else push('2none', '没定日子', i);
  }
  const keys = [...groups.keys()].sort();
  $('list').innerHTML = keys.length
    ? keys.map((k) => {
        const g = groups.get(k);
        const left = g.items.filter((i) => !i.done).length;
        return `<div class="group ${g.cls}"><h2><span>${esc(g.label)}</span><span>${left ? left + ' 项' : '都完成了'}</span></h2>${g.items.map(itemHtml).join('')}</div>`;
      }).join('')
    : '<p class="empty">还没有计划，在上面说一句试试</p>';
}

function renderDevice() {
  const d = state.settings.device;
  if (!d || !d.seen) {
    $('device').innerHTML = `冰箱贴还没连上来。<a href="/flash/?k=${encodeURIComponent(KEY)}">在电脑上打开刷固件页面</a>`;
    return;
  }
  const mins = Math.max(0, Math.round((Date.now() - new Date(d.seen)) / 60000));
  const ago = mins < 1 ? '刚刚' : mins < 60 ? `${mins} 分钟前` : `${Math.round(mins / 60)} 小时前`;
  const bat = d.battery ? `，电池 ${d.battery.toFixed(2)}V${d.battery < 3.55 ? '（该充电了）' : ''}` : '';
  $('device').textContent = `冰箱贴 ${ago}来取过画面${bat}。白天每 30 分钟更新一次，按一下它正面的按键可以马上更新。`;
}

function refreshScreen() {
  $('screen').src = `/api/image?k=${encodeURIComponent(KEY)}&t=${Date.now()}`;
}

function renderAll() {
  renderHeader(); renderOwner(); renderList(); renderDevice();
  if (document.activeElement !== $('note')) $('note').value = state.settings.note.text || '';
}

async function load({ quiet = false } = {}) {
  try {
    state = await api('/api/state');
    $('app').hidden = false;
    renderAll(); refreshScreen();
    if (!me) openWho();
  } catch (e) {
    if (!quiet) toast(e.message);
    if (!state) { $('locked').hidden = false; $('locked').querySelector('p').textContent = e.message + '，请检查链接后重试。'; }
  }
}

// ---- 输入时实时显示识别结果 ----
function updateHint() {
  const v = $('text').value.trim();
  if (!v) { $('hint').textContent = '点输入法上的麦克风就能直接说话'; return; }
  const p = parseEntry(v, state.today);
  if (p.owner === 'both' && !ownerTouched) { owner = 'both'; renderOwner(); }
  const when = p.date ? dayLabel(p.date, state.today) + (p.time ? ' ' + p.time : '') : (p.time ? '今天 ' + p.time : '没定日子');
  $('hint').innerHTML = `会记成：<b>${esc(when)}</b> · <b>${esc(p.title)}</b>`;
}
$('text').addEventListener('input', updateHint);

$('owner').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-owner]');
  if (!b) return;
  owner = b.dataset.owner; ownerTouched = true; renderOwner();
});

$('add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = $('text').value.trim();
  if (!v) return;
  const p = parseEntry(v, state.today);
  const t = state.today;
  const todayStr = `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`;
  try {
    const item = await api('/api/items', 'POST', { title: p.title, date: p.date || (p.time ? todayStr : null), time: p.time, owner });
    state.items.push(item);
    $('text').value = ''; ownerTouched = false; owner = me || 'both';
    updateHint(); renderOwner(); renderList(); refreshScreen();
  } catch (err) { toast(err.message); }
});

$('list').addEventListener('click', async (e) => {
  const row = e.target.closest('.item');
  if (!row) return;
  const item = state.items.find((i) => i.id === row.dataset.id);
  if (!item) return;
  try {
    if (e.target.closest('.del')) {
      if (!confirm(`删除「${item.title}」？`)) return;
      await api(`/api/items?id=${encodeURIComponent(item.id)}`, 'DELETE');
      state.items = state.items.filter((i) => i !== item);
    } else if (e.target.closest('.check')) {
      item.done = !item.done;
      renderList();
      await api(`/api/items?id=${encodeURIComponent(item.id)}`, 'PATCH', { done: item.done });
    } else return;
    renderList(); refreshScreen();
  } catch (err) { toast(err.message); load({ quiet: true }); }
});

$('noteForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const text = $('note').value.trim();
    await api('/api/settings', 'PUT', { note: { text, by: me || 'both' } });
    state.settings.note = { text, by: me || 'both' };
    $('note').blur(); refreshScreen();
    toast(text ? '留言贴上了' : '留言撕掉了');
  } catch (err) { toast(err.message); }
});

// ---- 我是谁 / 改名字 / 时区 ----
const ZONES = [
  ['Asia/Shanghai', '北京 / 上海'], ['Asia/Hong_Kong', '香港'], ['Asia/Taipei', '台北'], ['Asia/Tokyo', '东京'],
  ['Asia/Seoul', '首尔'], ['Asia/Singapore', '新加坡'], ['Australia/Sydney', '悉尼'], ['Pacific/Auckland', '奥克兰'],
  ['Europe/London', '伦敦'], ['Europe/Paris', '巴黎 / 柏林'], ['America/New_York', '纽约 / 多伦多（美东）'],
  ['America/Chicago', '芝加哥（美中）'], ['America/Denver', '丹佛（山地）'], ['America/Los_Angeles', '洛杉矶 / 温哥华（美西）'],
];
function fillZones(current) {
  const list = ZONES.some(([z]) => z === current) ? ZONES : [[current, current], ...ZONES];
  $('tz').innerHTML = list.map(([z, n]) => `<option value="${esc(z)}"${z === current ? ' selected' : ''}>${esc(n)}</option>`).join('');
}
$('tzHere').addEventListener('click', () => {
  fillZones(Intl.DateTimeFormat().resolvedOptions().timeZone);
});
function openWho() {
  fillZones(state.settings.tz);
  $('nameA').value = state.settings.names.a;
  $('nameB').value = state.settings.names.b;
  for (const r of document.querySelectorAll('input[name=me]')) r.checked = r.value === (me || 'a');
  $('whoDlg').showModal();
}
$('who').addEventListener('click', openWho);
$('whoForm').addEventListener('submit', async () => {
  me = document.querySelector('input[name=me]:checked').value;
  localStorage.setItem('me', me);
  owner = me;
  const names = { a: $('nameA').value.trim() || '我', b: $('nameB').value.trim() || 'TA' };
  if (names.a !== state.settings.names.a || names.b !== state.settings.names.b) {
    state.settings.names = names;
    try { await api('/api/settings', 'PUT', { names }); } catch (err) { toast(err.message); }
  }
  const tz = $('tz').value;
  if (tz && tz !== state.settings.tz) {
    try { await api('/api/settings', 'PUT', { tz }); toast('时区改好了'); } catch (err) { toast(err.message); }
    return load({ quiet: true }); // "今天"可能变了，重新取一遍
  }
  renderAll(); refreshScreen();
});

// ---- 网页自带的语音识别（有的浏览器才有；没有就用输入法的麦克风）----
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  const mic = $('mic');
  mic.hidden = false;
  let rec = null;
  mic.addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = 'zh-CN'; rec.interimResults = true;
    rec.onresult = (ev) => {
      $('text').value = Array.from(ev.results).map((r) => r[0].transcript).join('').replace(/[。.]$/, '');
      updateHint();
    };
    rec.onerror = (ev) => { if (ev.error !== 'aborted' && ev.error !== 'no-speech') toast('这个浏览器的语音用不了，请点输入法上的麦克风'); };
    rec.onend = () => { rec = null; mic.classList.remove('on'); };
    try { rec.start(); mic.classList.add('on'); } catch { rec = null; }
  });
}

// ---- 添加到主屏幕后仍然带着密钥打开 ----
if (KEY) {
  const manifest = {
    name: '冰箱贴', short_name: '冰箱贴', display: 'standalone',
    background_color: '#fbf6ec', theme_color: '#fbf6ec',
    start_url: `${location.origin}/?k=${encodeURIComponent(KEY)}`, scope: `${location.origin}/`,
    icons: [{ src: `${location.origin}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
  };
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify(manifest));
  document.head.appendChild(link);
}

if (!KEY) $('locked').hidden = false;
else {
  load();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load({ quiet: true }); });
  setInterval(() => { if (!document.hidden && document.activeElement === document.body) load({ quiet: true }); }, 30000);
}
