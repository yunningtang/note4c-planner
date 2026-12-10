// 把计划排成 NOTE4C 的 400×300 四色画面。
// 不靠抗锯齿后再量化（会出杂色点），而是自己维护一张颜色索引图：
// 矩形直接填，文字先单独画成黑白蒙版再按阈值盖上去，所以每个像素都是纯色。
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { encodeIndexedPng } from './png.js';
import { toDate, addDays, ymd, fromYmd, WD } from '../public/parse.js';
import { getPeople, initial } from '../public/people.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fontDir = path.join(here, '..', 'fonts');
GlobalFonts.registerFromPath(path.join(fontDir, 'NotoSansSC-Medium.ttf'), 'NoteMedium');
GlobalFonts.registerFromPath(path.join(fontDir, 'NotoSansSC-Bold.ttf'), 'NoteBold');

export const W = 400, H = 300;
const K = 0, WH = 1, Y = 2, R = 3;

class Screen {
  constructor() {
    this.px = new Uint8Array(W * H).fill(WH);
    this.scratch = createCanvas(W, 64);
    this.ctx = this.scratch.getContext('2d');
  }
  rect(x, y, w, h, c) {
    const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(W, Math.round(x + w)), y1 = Math.min(H, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) this.px.fill(c, yy * W + x0, yy * W + x1);
  }
  frame(x, y, w, h, c, t = 1) {
    this.rect(x, y, w, t, c); this.rect(x, y + h - t, w, t, c);
    this.rect(x, y, t, h, c); this.rect(x + w - t, y, t, h, c);
  }
  font(size, bold) { this.ctx.font = `${size}px ${bold ? 'NoteBold' : 'NoteMedium'}`; }
  measure(text, size, bold) { this.font(size, bold); return this.ctx.measureText(text).width; }
  // 超宽就截断加省略号
  fit(text, maxW, size, bold) {
    if (this.measure(text, size, bold) <= maxW) return text;
    const chars = Array.from(text);
    while (chars.length > 1 && this.measure(chars.join('') + '…', size, bold) > maxW) chars.pop();
    return chars.join('') + '…';
  }
  // (x, y) 是文字框左上角；返回文字宽度
  text(str, x, y, size, c, { bold = false, align = 'left' } = {}) {
    if (!str) return 0;
    const w = Math.ceil(this.measure(str, size, bold)) + 2;
    const h = Math.ceil(size * 1.4);
    const ctx = this.ctx;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, 64);
    ctx.fillStyle = '#000';
    this.font(size, bold);
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, 1, Math.round(size * 1.05));
    const data = ctx.getImageData(0, 0, Math.min(w, W), h).data;
    const cw = Math.min(w, W);
    let ox = Math.round(x);
    if (align === 'right') ox -= w;
    else if (align === 'center') ox -= Math.round(w / 2);
    const oy = Math.round(y);
    for (let yy = 0; yy < h; yy++) {
      const ty = oy + yy;
      if (ty < 0 || ty >= H) continue;
      for (let xx = 0; xx < cw; xx++) {
        const tx = ox + xx;
        if (tx < 0 || tx >= W) continue;
        if (data[(yy * cw + xx) * 4] < 150) this.px[ty * W + tx] = c;
      }
    }
    return w - 2;
  }
  // 归属标记：一个带名字首字的小色块；person 为空表示大家一起的，画一个小黑点
  marker(x, y, s, person) {
    if (!person) { const d = Math.round(s / 3); this.rect(x + (s - d) / 2, y + (s - d) / 2, d, d, K); return; }
    // [底色, 边框色, 字色]
    const [fill, border, ink] = [[R, R, WH], [Y, K, K], [K, K, WH], [WH, K, K], [WH, R, R], [K, K, Y]][person.style] || [K, K, WH];
    this.rect(x, y, s, s, border);
    const b = person.style === 4 ? 2 : 1;
    this.rect(x + b, y + b, s - 2 * b, s - 2 * b, fill);
    const fs = s - 5;
    const ch = initial(person.name);
    const w = this.measure(ch, fs, true);
    this.text(ch, x + (s - w) / 2 - 1, y + (s - fs) / 2 - fs * 0.16, fs, ink, { bold: true });
  }
}

// ---- 排序：决定什么排在前面 ----
export function arrange(items, today) {
  const base = toDate(today);
  const todayStr = ymd(base);
  const horizon = ymd(addDays(base, 30));
  const open = items.filter((i) => !i.done);
  const byTime = (a, b) => {
    if (!!a.time !== !!b.time) return a.time ? -1 : 1; // 有时间的排前面
    return (a.time || '').localeCompare(b.time || '') || (a.created_at || '').localeCompare(b.created_at || '');
  };
  const overdue = open.filter((i) => i.date && i.date < todayStr).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));
  const todays = open.filter((i) => i.date === todayStr).sort(byTime);
  const someday = open.filter((i) => !i.date).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
  const upcoming = open
    .filter((i) => i.date && i.date > todayStr && i.date <= horizon)
    .sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));
  return { overdue, todays, someday, upcoming, todayStr };
}

function shortDay(dateStr, base) {
  const dt = fromYmd(dateStr);
  const diff = Math.round((dt - base) / 86400000);
  const md = `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`;
  if (diff === 1) return `明天 ${WD[dt.getUTCDay()]}`;
  if (diff === 2) return `后天 ${WD[dt.getUTCDay()]}`;
  return `${WD[dt.getUTCDay()]} ${md}`;
}

// ---- 各页共用的顶栏：左边标题，右边成员图例 ----
const HEAD = 40;
function header(s, { big, small, smallColor = WH, people, battery }) {
  const solo = people.length < 2;
  s.rect(0, 0, W, HEAD, K);
  let x = 10;
  x += s.text(big, x, 4, 24, WH, { bold: true }) + 10;
  if (small) x += s.text(small, x, 9, 18, smallColor, { bold: true });
  // 右侧图例：每个人的标记和名字；放不下就只留标记
  let rx = W - 8;
  if (!solo) {
    const full = people.reduce((n, p) => n + 18 + 4 + s.measure(p.name, 14, true) + 8, 0);
    const withNames = full <= W - 8 - x - 12;
    for (const p of [...people].reverse()) {
      if (withNames) { rx -= s.measure(p.name, 14, true); s.text(p.name, rx, 10, 14, WH, { bold: true }); rx -= 4; }
      rx -= 18;
      // 黑底上给深色标记加一圈白边
      s.rect(rx - 1, 10, 20, 20, WH);
      s.marker(rx, 11, 18, p);
      rx -= 8;
    }
  }
  if (battery != null && battery > 0 && battery < 3.55) {
    const lw = s.measure('电量低', 13, true) + 10;
    rx -= lw;
    s.rect(rx, 10, lw, 21, R);
    s.text('电量低', rx + 5, 11, 13, WH, { bold: true });
  }
}

const byTime = (a, b) => {
  if (!!a.time !== !!b.time) return a.time ? -1 : 1;
  return (a.time || '').localeCompare(b.time || '') || (a.created_at || '').localeCompare(b.created_at || '');
};

// ---- 第 1 页：计划（今天 + 接下来）----
function renderPlan({ items, settings, today, battery }) {
  const s = new Screen();
  const base = toDate(today);
  const { overdue, todays, someday, upcoming } = arrange(items, today);
  const people = getPeople(settings);
  const solo = people.length < 2; // 只有一个人时不需要区分，所有标记都省掉
  const who = (i) => people.find((p) => p.id === i.owner) || null;
  const note = (settings.note && settings.note.text || '').trim();

  const wd = base.getUTCDay();
  header(s, { big: `${today.m}月${today.d}日`, small: WD[wd], smallColor: wd === 0 || wd === 6 ? Y : WH, people, battery });

  // ---- 底部留言条 ----
  const NOTE_H = note ? 32 : 0;
  const bodyTop = HEAD, bodyBottom = H - NOTE_H;
  if (note) {
    s.rect(0, bodyBottom, W, NOTE_H, Y);
    s.rect(0, bodyBottom, W, 2, K);
    s.rect(8, bodyBottom + 8, 40, 19, K);
    s.text('留言', 13, bodyBottom + 8, 14, WH, { bold: true });
    s.text(s.fit(note, W - 64, 17, true), 56, bodyBottom + 5, 17, K, { bold: true });
  }

  // ---- 左栏：今天 ----
  const SPLIT = 240;
  s.rect(SPLIT, bodyTop + 6, 2, bodyBottom - bodyTop - 12, K);

  let y = bodyTop + 6;
  s.rect(8, y + 2, 4, 18, R);
  s.text('今天', 18, y - 1, 16, K, { bold: true });
  const leftRows = [
    ...overdue.map((i) => ({ i, tag: `${+i.date.slice(5, 7)}/${+i.date.slice(8, 10)}`, late: true })),
    ...todays.map((i) => ({ i, tag: i.time || '' })),
    ...someday.map((i) => ({ i, tag: '' })),
  ];
  const openCount = leftRows.length;
  if (openCount) s.text(`${openCount} 项`, SPLIT - 8, y + 2, 13, K, { align: 'right' });
  y += 26;
  const ROW = 27;
  const maxLeft = Math.floor((bodyBottom - y - 2) / ROW);
  if (!leftRows.length) {
    const cy = (y + bodyBottom) / 2;
    s.text('今天没有安排', SPLIT / 2, cy - 26, 18, K, { bold: true, align: 'center' });
    s.text('好好休息一下吧', SPLIT / 2, cy + 2, 14, K, { align: 'center' });
  }
  const showLeft = leftRows.length > maxLeft ? maxLeft - 1 : leftRows.length;
  for (let n = 0; n < showLeft; n++) {
    const { i, tag, late } = leftRows[n];
    let tx = 8;
    if (!solo) { s.marker(8, y + 4, 18, who(i)); tx = 32; }
    if (tag) {
      tx += s.text(tag, tx, y + 3, 15, late ? R : K, { bold: true }) + 6;
    }
    s.text(s.fit(i.title, SPLIT - 6 - tx, 18, false), tx, y, 18, late ? R : K);
    y += ROW;
  }
  if (leftRows.length > showLeft) {
    s.text(`还有 ${leftRows.length - showLeft} 项…`, solo ? 8 : 32, y + 2, 15, R, { bold: true });
  }

  // ---- 右栏：接下来 ----
  const RX = SPLIT + 10;
  y = bodyTop + 6;
  s.rect(RX, y + 2, 4, 18, K);
  s.text('接下来', RX + 10, y - 1, 16, K, { bold: true });
  y += 26;
  if (!upcoming.length) {
    s.text('暂时没有', RX + 10, y + 4, 14, K);
  }
  const lines = [];
  let lastDate = null;
  for (const i of upcoming) {
    if (i.date !== lastDate) { lines.push({ head: i.date }); lastDate = i.date; }
    lines.push({ i });
  }
  const HEAD_H = 20, ITEM_H = 21;
  let shown = 0;
  for (let n = 0; n < lines.length; n++) {
    const ln = lines[n];
    const need = ln.head ? HEAD_H + ITEM_H : ITEM_H;
    const restItems = upcoming.length - shown;
    // 留一行给"还有 N 项"
    const reserve = n + (ln.head ? 2 : 1) < lines.length ? 18 : 0;
    if (y + need + reserve > bodyBottom - 2) {
      s.text(`还有 ${restItems} 项…`, RX, y + 1, 13, R, { bold: true });
      break;
    }
    if (ln.head) {
      const dt = fromYmd(ln.head);
      const weekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
      const label = shortDay(ln.head, base);
      const lw = s.measure(label, 13, true);
      s.text(label, RX, y, 13, weekend ? R : K, { bold: true });
      s.rect(RX + lw + 6, y + 10, W - 8 - (RX + lw + 6), 1, K);
      y += HEAD_H;
    } else {
      const { i } = ln;
      const lx = solo ? RX : RX + 20;
      if (!solo) s.marker(RX, y + 2, 16, who(i));
      const label = i.time ? `${i.time} ${i.title}` : i.title;
      s.text(s.fit(label, W - 6 - lx, 15, false), lx, y - 1, 15, K);
      y += ITEM_H;
      shown++;
    }
  }
  return s.px;
}

// ---- 第 2 页：未来七天，一天一行 ----
function renderWeek({ items, settings, today, battery }) {
  const s = new Screen();
  const base = toDate(today);
  const people = getPeople(settings);
  const solo = people.length < 2;
  const who = (i) => people.find((p) => p.id === i.owner) || null;
  const last = addDays(base, 6);
  header(s, { big: '未来七天', small: `${today.m}/${today.d}–${last.getUTCMonth() + 1}/${last.getUTCDate()}`, people, battery });
  const open = items.filter((i) => !i.done && i.date);
  const ROW = (H - HEAD) / 7;
  const LABEL = 66;
  for (let n = 0; n < 7; n++) {
    const dt = addDays(base, n);
    const y = Math.round(HEAD + n * ROW), h = Math.round(HEAD + (n + 1) * ROW) - y;
    const weekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
    if (n === 0) s.rect(0, y, LABEL, h, Y);
    if (n > 0) s.rect(0, y, W, 1, K);
    s.text(n === 0 ? '今天' : WD[dt.getUTCDay()], 8, y + 1, 15, weekend && n ? R : K, { bold: true });
    s.text(`${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`, 8, y + 18, 12, K);
    s.rect(LABEL, y, 1, h, K);
    const list = open.filter((i) => i.date === ymd(dt)).sort(byTime);
    // 一行一条，最多两条；更多的写成"+N"
    const show = list.length > 2 ? 1 : list.length;
    const lineH = 17, top = y + (h - (list.length > 1 ? 2 : 1) * lineH) / 2;
    for (let k = 0; k < show; k++) {
      const i = list[k];
      let tx = LABEL + 8;
      const ly = Math.round(top + k * lineH);
      if (!solo) { s.marker(tx, ly + 2, 14, who(i)); tx += 19; }
      const label = i.time ? `${i.time} ${i.title}` : i.title;
      s.text(s.fit(label, W - 6 - tx, 14, false), tx, ly - 2, 14, K);
    }
    if (list.length > show) {
      s.text(`还有 ${list.length - show} 项`, LABEL + 8, Math.round(top + show * lineH) - 1, 13, R, { bold: true });
    }
  }
  return s.px;
}

// ---- 第 3 页：月历，周一开头 ----
function renderMonth({ items, settings, today, battery }) {
  const s = new Screen();
  const people = getPeople(settings);
  const solo = people.length < 2;
  header(s, { big: `${today.y}年${today.m}月`, people, battery });
  const first = new Date(Date.UTC(today.y, today.m - 1, 1));
  const days = new Date(Date.UTC(today.y, today.m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const rows = Math.ceil((lead + days) / 7);
  const HEADROW = 22, CW = W / 7, CH = (H - HEAD - HEADROW) / rows;
  ['一', '二', '三', '四', '五', '六', '日'].forEach((t, c) => {
    s.text(t, Math.round(c * CW + CW / 2), HEAD + 1, 13, c >= 5 ? R : K, { bold: true, align: 'center' });
  });
  s.rect(0, HEAD + HEADROW - 1, W, 1, K);
  const open = items.filter((i) => !i.done && i.date);
  const fillOf = (p) => (p ? [R, Y, K, WH, WH, K][p.style] ?? K : K);
  for (let d = 1; d <= days; d++) {
    const idx = lead + d - 1, c = idx % 7, r = Math.floor(idx / 7);
    const x = Math.round(c * CW), y = Math.round(HEAD + HEADROW + r * CH);
    const w = Math.round((c + 1) * CW) - x, h = Math.round(HEAD + HEADROW + (r + 1) * CH) - y;
    const isToday = d === today.d;
    if (isToday) { s.rect(x + 2, y + 2, w - 4, h - 4, K); s.rect(x + 4, y + 4, w - 8, h - 8, Y); }
    s.text(String(d), x + w / 2, y + 3, 16, c >= 5 && !isToday ? R : K, { bold: true, align: 'center' });
    const ds = `${today.y}-${String(today.m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const list = open.filter((i) => i.date === ds).sort(byTime);
    if (!list.length) continue;
    // 每件事一个小方块（按人上色），最多 4 个
    const n = Math.min(4, list.length), size = 8, gap = 3;
    let mx = Math.round(x + (w - (n * size + (n - 1) * gap)) / 2);
    const my = y + h - size - 6;
    for (let k = 0; k < n; k++) {
      const p = solo ? null : people.find((q) => q.id === list[k].owner) || null;
      s.rect(mx, my, size, size, K);
      const f = fillOf(p);
      if (f !== K) s.rect(mx + 1, my + 1, size - 2, size - 2, f);
      mx += size + gap;
    }
  }
  return s.px;
}

// ---- 页面清单 ----
export const PAGES = [
  { id: 'plan', name: '计划', render: renderPlan },
  { id: 'week', name: '七天', render: renderWeek },
  { id: 'month', name: '月历', render: renderMonth },
];
export function enabledPages(settings) {
  const on = Array.isArray(settings.pages) ? settings.pages : ['plan'];
  const list = PAGES.filter((p) => p.id === 'plan' || on.includes(p.id)).map((p) => p.id);
  return list;
}
// 设备按键翻页：EXT1（侧面下键）下一页，EXT0（正面圆键）上一页，其他情况停在原页
export function nextPage(settings, current, source) {
  const list = enabledPages(settings);
  let n = Math.max(0, list.indexOf(current));
  if (list.length > 1) {
    if (source === 'EXT1') n = (n + 1) % list.length;
    else if (source === 'EXT0') n = (n - 1 + list.length) % list.length;
  }
  return list[n];
}

export function renderIndices(state) {
  const page = PAGES.find((p) => p.id === state.page) || PAGES[0];
  return page.render(state);
}

export function renderPng(state) {
  const px = renderIndices(state);
  const hash = crypto.createHash('sha256').update(px).digest('hex').slice(0, 16);
  return { png: encodeIndexedPng(px, W, H), hash };
}
