import { parseEntry, dayLabel } from '/parse.js';
import { MAX_PEOPLE, initial } from '/people.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- 密钥是可选的：服务器没要求时直接打开网址就能用 ----
const urlKey = new URLSearchParams(location.search).get('k');
if (urlKey) localStorage.setItem('key', urlKey);
const KEY = urlKey || localStorage.getItem('key') || '';
const Q = KEY ? `?k=${encodeURIComponent(KEY)}` : '';
if (KEY && !urlKey) history.replaceState(null, '', `/${Q}`);

let state = null;
let me = localStorage.getItem('me');
let owner = me || 'both';
let ownerTouched = false;

async function api(path, method = 'GET', body) {
  const res = await fetch(path, {
    method,
    headers: { ...(KEY ? { 'x-key': KEY } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(res.status === 401 ? '这里需要用带密钥的专属链接打开' : `出错了（${res.status}）`);
  return res.json();
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

const people = () => state.settings.people;
const person = (id) => people().find((p) => p.id === id) || null;
const sharedName = () => (people().length > 2 ? '大家' : '一起');
const nameOf = (id) => (person(id) ? person(id).name : sharedName());
// 带名字首字的小色块，和冰箱屏幕上的标记一致；没有归属的画一个小点
const chip = (id) => {
  const p = person(id);
  return p ? `<span class="chip s${p.style}">${esc(initial(p.name))}</span>` : '<span class="chip all"></span>';
};

function renderOwner() {
  const solo = people().length < 2;
  $('owner').hidden = solo;
  if (solo) { owner = 'both'; return; }
  if (owner !== 'both' && !person(owner)) owner = person(me) ? me : 'both';
  const order = [...people().filter((p) => p.id === me), ...people().filter((p) => p.id !== me)].map((p) => p.id).concat('both');
  $('owner').innerHTML = order.map((w) =>
    `<button type="button" role="radio" aria-checked="${w === owner}" data-owner="${w}">${chip(w)}${esc(nameOf(w))}</button>`).join('');
}

function renderHeader() {
  const t = state.today;
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(Date.UTC(t.y, t.m - 1, t.d)).getUTCDay()];
  $('today').textContent = `${t.m}月${t.d}日 ${wd}`;
  $('who').innerHTML = (person(me) ? `${chip(me)}${esc(nameOf(me))}` : '设置') + '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg>';
}

function itemHtml(i) {
  return `<div class="item${i.done ? ' done' : ''}" data-id="${esc(i.id)}">
    <button class="check" aria-pressed="${i.done}" aria-label="完成：${esc(i.title)}"><span class="box"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></button>
    ${people().length < 2 ? '' : chip(i.owner)}
    <div class="body">${i.time ? `<span class="time">${esc(i.time)}</span>` : ''}${esc(i.title)}</div>
    <button class="del" aria-label="删除：${esc(i.title)}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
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
    $('device').innerHTML = `冰箱贴还没连上来。<a href="/flash/${Q}">在电脑上打开刷固件页面</a>`;
    return;
  }
  const mins = Math.max(0, Math.round((Date.now() - new Date(d.seen)) / 60000));
  const ago = mins < 1 ? '刚刚' : mins < 60 ? `${mins} 分钟前` : `${Math.round(mins / 60)} 小时前`;
  const bat = d.battery ? `，电池 ${d.battery.toFixed(2)}V${d.battery < 3.55 ? '（该充电了）' : ''}` : '';
  $('device').textContent = `冰箱贴 ${ago}来取过画面${bat}。白天每 30 分钟更新一次，按一下它的按键可以马上更新。`;
}

// ---- 冰箱上的页面：预览每一页，决定哪些页出现在冰箱上 ----
const PAGE_LIST = [['plan', '计划'], ['week', '七天'], ['photo', '照片']];
let viewPage = 'plan';
const pagesOn = () => ['plan', ...(state.settings.pages || []).filter((p) => p !== 'plan')];
function renderPages() {
  const on = pagesOn();
  $('pageTabs').innerHTML = PAGE_LIST.map(([id, name]) =>
    `<button type="button" role="tab" aria-selected="${id === viewPage}" aria-checked="${id === viewPage}" data-page="${id}"><span class="on-dot${on.includes(id) ? ' on' : ''}" aria-hidden="true"></span>${name}</button>`).join('');
  $('pageOn').checked = on.includes(viewPage);
  $('pageOn').disabled = viewPage === 'plan';
  $('pageOnRow').querySelector('span').textContent = viewPage === 'plan' ? '"计划"页一直显示' : '在冰箱上显示这一页';
  $('photoRow').hidden = viewPage !== 'photo';
  $('photoDel').hidden = !state.settings.photo;
  $('photoPick').textContent = state.settings.photo ? '换一张照片' : '选一张照片';
  $('pageHint').textContent = on.length > 1
    ? `冰箱上有 ${on.length} 页（带绿点的）。按侧面下键翻到下一页，按正面圆键翻回上一页，每次翻页屏幕会闪十几秒。`
    : '现在冰箱上只有"计划"一页。切到别的页面打开开关，就能用按键翻页。';
}
$('pageTabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-page]');
  if (!b) return;
  viewPage = b.dataset.page; renderPages(); refreshScreen();
});
$('pageOn').addEventListener('change', async () => {
  const set = new Set(pagesOn());
  if ($('pageOn').checked) set.add(viewPage); else set.delete(viewPage);
  const pages = PAGE_LIST.map(([id]) => id).filter((id) => set.has(id));
  try { await api('/api/settings', 'PUT', { pages }); state.settings.pages = pages; } catch (err) { toast(err.message); }
  renderPages();
});

// ---- 照片：在手机上裁成 400×300，再抖动成黑白黄红四色，传 30000 字节上去 ----
const PAL = [[0, 0, 0], [255, 255, 255], [255, 225, 0], [215, 25, 25]];
function ditherPhoto(img) {
  const W = 400, H = 300;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const sw = img.naturalWidth, sh = img.naturalHeight;
  const k = Math.max(W / sw, H / sh), cw = W / k, ch = H / k;   // 居中裁满
  ctx.drawImage(img, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const buf = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) for (let j = 0; j < 3; j++) {
    buf[i * 3 + j] = Math.min(255, Math.max(0, (d[i * 4 + j] - 128) * 1.15 + 134));   // 墨水屏偏暗，稍微提亮加对比
  }
  const out = new Uint8Array(W * H / 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, r = buf[i * 3], g = buf[i * 3 + 1], b = buf[i * 3 + 2];
    let best = 0, bd = Infinity;
    for (let p = 0; p < 4; p++) {
      const dr = r - PAL[p][0], dg = g - PAL[p][1], db = b - PAL[p][2];
      const dist = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
      if (dist < bd) { bd = dist; best = p; }
    }
    out[i >> 2] |= best << (6 - (i & 3) * 2);
    const e = [r - PAL[best][0], g - PAL[best][1], b - PAL[best][2]];
    const spread = (xx, yy, f) => {
      if (xx < 0 || xx >= W || yy >= H) return;
      const q = (yy * W + xx) * 3;
      buf[q] += e[0] * f; buf[q + 1] += e[1] * f; buf[q + 2] += e[2] * f;
    };
    spread(x + 1, y, 7 / 16); spread(x - 1, y + 1, 3 / 16); spread(x, y + 1, 5 / 16); spread(x + 1, y + 1, 1 / 16);
  }
  let bin = '';
  for (let i = 0; i < out.length; i += 8192) bin += String.fromCharCode.apply(null, out.subarray(i, i + 8192));
  return btoa(bin);
}
$('photoFile').addEventListener('change', async () => {
  const f = $('photoFile').files[0];
  $('photoFile').value = '';
  if (!f) return;
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('这张图片打不开，换一张试试')); img.src = url; });
    $('photoPick').textContent = '正在上传…';
    const r = await api('/api/photo', 'PUT', { data: ditherPhoto(img) });
    state.settings.photo = { at: r.at };
    toast('照片已传上去');
  } catch (err) { toast(err.message); }
  URL.revokeObjectURL(url);
  renderPages(); refreshScreen();
});
$('photoDel').addEventListener('click', async () => {
  if (!confirm('删除冰箱上的照片？')) return;
  try { await api('/api/photo', 'DELETE'); state.settings.photo = null; } catch (err) { toast(err.message); }
  renderPages(); refreshScreen();
});

function refreshScreen() {
  $('screen').src = `/api/image${Q}${Q ? '&' : '?'}page=${viewPage}&t=${Date.now()}`;
}

function renderAll() {
  renderHeader(); renderOwner(); renderList(); renderDevice(); renderPages();
  if (document.activeElement !== $('note')) $('note').value = state.settings.note.text || '';
}

async function load({ quiet = false } = {}) {
  try {
    state = await api('/api/state');
    $('app').hidden = false;
    renderAll(); refreshScreen();
    if (!person(me)) { me = null; openWho(); }
  } catch (e) {
    if (!quiet) toast(e.message);
    if (!state) { $('locked').hidden = false; $('locked').querySelector('p').textContent = e.message + '。'; }
  }
}

// ---- 输入时实时显示识别结果 ----
function updateHint() {
  const v = $('text').value.trim();
  if (!v) { $('hint').textContent = '可以直接说话：点输入法上的麦克风'; return; }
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
  const btn = e.submitter || $('add').querySelector('button[type=submit]');
  btn.disabled = true; btn.textContent = '添加中…';
  try {
    const item = await api('/api/items', 'POST', { title: p.title, date: p.date || (p.time ? todayStr : null), time: p.time, owner });
    state.items.push(item);
    $('text').value = ''; ownerTouched = false; owner = person(me) && people().length > 1 ? me : 'both';
    updateHint(); renderOwner(); renderList(); refreshScreen();
  } catch (err) { toast(err.message); }
  finally { btn.disabled = false; btn.textContent = '添加'; }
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
let draft = []; // 对话框里正在编辑的成员列表
function renderPeopleForm(focusLast = false) {
  const chosen = (document.querySelector('input[name=me]:checked') || {}).value || me || draft[0].id;
  $('people').innerHTML = draft.map((p, n) => `<div class="pick" data-n="${n}">
      <input type="radio" name="me" value="${esc(p.id)}"${p.id === chosen ? ' checked' : ''} aria-label="我是这一位">
      <span class="chip s${p.style}">${esc(initial(p.name || '?'))}</span>
      <input type="text" class="pname" maxlength="4" value="${esc(p.name)}" placeholder="名字" aria-label="第 ${n + 1} 位的名字">
      <button type="button" class="rm" aria-label="删掉 ${esc(p.name || '这一位')}"${draft.length < 2 ? ' disabled' : ''}>删除</button>
    </div>`).join('');
  if (!document.querySelector('input[name=me]:checked')) document.querySelector('input[name=me]').checked = true;
  $('addPerson').hidden = draft.length >= MAX_PEOPLE;
  if (focusLast) $('people').querySelector('.pick:last-child .pname').focus();
}
$('people').addEventListener('input', (e) => {
  const row = e.target.closest('.pick');
  if (!row || !e.target.classList.contains('pname')) return;
  draft[+row.dataset.n].name = e.target.value;
  row.querySelector('.chip').textContent = initial(e.target.value || '?');
});
$('people').addEventListener('click', (e) => {
  const row = e.target.closest('.pick');
  if (!row || !e.target.closest('.rm') || draft.length < 2) return;
  draft.splice(+row.dataset.n, 1);
  renderPeopleForm();
});
$('addPerson').addEventListener('click', () => {
  const used = new Set(draft.map((p) => p.style));
  const style = [0, 1, 2, 3, 4, 5].find((n) => !used.has(n)) ?? 0;
  draft.push({ id: 'p' + Math.random().toString(36).slice(2, 8), name: '', style });
  renderPeopleForm(true);
});

// 配色只存在这台手机上
const THEMES = [
  ['plain', '素白', 'linear-gradient(135deg, #ffffff, #dfe2ea)'],
  ['sky', '晴空', 'linear-gradient(135deg, #b9d7ff, #d9c8ff 55%, #bfeee6)'],
  ['rose', '蔷薇', 'linear-gradient(135deg, #ffc9de, #e3ccff 60%, #ffd9c9)'],
  ['mint', '薄荷', 'linear-gradient(135deg, #b8ecd9, #bfe3f7 60%, #dff2b9)'],
  ['warm', '暖阳', 'linear-gradient(135deg, #ffd27a, #ff9d8a 60%, #a9c9ff)'],
];
function renderThemes() {
  const cur = localStorage.getItem('theme') || 'plain';
  $('themes').innerHTML = THEMES.map(([id, name, sw]) =>
    `<label><input type="radio" name="theme" value="${id}"${id === cur ? ' checked' : ''}><span class="sw" style="background:${sw}"></span>${name}</label>`).join('');
}
$('themes').addEventListener('change', (e) => {
  const id = e.target.value;
  if (id === 'plain') { localStorage.removeItem('theme'); delete document.documentElement.dataset.theme; }
  else { localStorage.setItem('theme', id); document.documentElement.dataset.theme = id; }
});
function openWho() {
  renderThemes();
  fillZones(state.settings.tz);
  draft = people().map((p) => ({ ...p }));
  renderPeopleForm();
  $('whoDlg').showModal();
}
$('who').addEventListener('click', openWho);
$('settingsBtn').addEventListener('click', openWho);
$('whoForm').addEventListener('submit', async (e) => {
  if (draft.some((p) => !p.name.trim())) { e.preventDefault(); toast('每个人都要有名字，或者把空的那位删掉'); return; }
  me = document.querySelector('input[name=me]:checked').value;
  localStorage.setItem('me', me);
  owner = draft.length > 1 ? me : 'both';
  let changed = false;
  const next = draft.map((p) => ({ ...p, name: p.name.trim() }));
  if (JSON.stringify(next) !== JSON.stringify(people())) {
    try { await api('/api/settings', 'PUT', { people: next }); state.settings.people = next; changed = true; } catch (err) { toast(err.message); }
  }
  const tz = $('tz').value;
  if (tz && tz !== state.settings.tz) {
    try { await api('/api/settings', 'PUT', { tz }); changed = true; } catch (err) { toast(err.message); }
  }
  if (changed) { toast('改好了'); return load({ quiet: true }); }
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
{
  const manifest = {
    name: '冰箱贴', short_name: '冰箱贴', display: 'standalone',
    background_color: '#f4f4f6', theme_color: '#f4f4f6',
    start_url: `${location.origin}/${Q}`, scope: `${location.origin}/`,
    icons: [{ src: `${location.origin}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
  };
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify(manifest));
  document.head.appendChild(link);
}

{
  load();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load({ quiet: true }); });
  setInterval(() => { if (!document.hidden && document.activeElement === document.body) load({ quiet: true }); }, 30000);
}
