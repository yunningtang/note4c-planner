// 把计划排成 NOTE4C 的 400×300 四色画面。
// 不靠抗锯齿后再量化（会出杂色点），而是自己维护一张颜色索引图：
// 矩形直接填，文字先单独画成黑白蒙版再按阈值盖上去，所以每个像素都是纯色。
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { encodeIndexedPng } from './png.js';
import { toDate, addDays, ymd, fromYmd, WD } from '../public/parse.js';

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
  // 归属标记：A 红块、B 黄块（黑边，白底上才看得清）、一起 黑块
  marker(x, y, s, owner) {
    if (owner === 'a') this.rect(x, y, s, s, R);
    else if (owner === 'b') { this.rect(x, y, s, s, K); this.rect(x + 2, y + 2, s - 4, s - 4, Y); }
    else this.rect(x, y, s, s, K);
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

export function renderIndices({ items, settings, today, battery }) {
  const s = new Screen();
  const base = toDate(today);
  const { overdue, todays, someday, upcoming } = arrange(items, today);
  const names = settings.names || { a: '我', b: 'TA' };
  const note = (settings.note && settings.note.text || '').trim();

  // ---- 顶栏 ----
  const HEAD = 40;
  s.rect(0, 0, W, HEAD, K);
  let x = 10;
  x += s.text(`${today.m}月${today.d}日`, x, 4, 24, WH, { bold: true }) + 10;
  const wd = base.getUTCDay();
  s.text(WD[wd], x, 9, 18, wd === 0 || wd === 6 ? Y : WH, { bold: true });
  // 右侧图例：谁是什么颜色
  let rx = W - 8;
  for (const who of ['b', 'a']) {
    const nm = Array.from(names[who] || '').slice(0, 4).join('');
    rx -= s.measure(nm, 14, true);
    s.text(nm, rx, 10, 14, WH, { bold: true });
    rx -= 16;
    s.rect(rx, 14, 12, 12, who === 'a' ? R : Y);
    rx -= 10;
  }
  if (battery != null && battery > 0 && battery < 3.55) {
    const lw = s.measure('电量低', 13, true) + 10;
    rx -= lw;
    s.rect(rx, 10, lw, 21, R);
    s.text('电量低', rx + 5, 11, 13, WH, { bold: true });
  }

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
    s.marker(8, y + 6, 14, i.owner);
    let tx = 28;
    if (tag) {
      tx += s.text(tag, tx, y + 3, 15, late ? R : K, { bold: true }) + 6;
    }
    s.text(s.fit(i.title, SPLIT - 6 - tx, 18, false), tx, y, 18, late ? R : K);
    y += ROW;
  }
  if (leftRows.length > showLeft) {
    s.text(`还有 ${leftRows.length - showLeft} 项…`, 28, y + 2, 15, R, { bold: true });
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
      s.marker(RX, y + 5, 10, i.owner);
      const label = i.time ? `${i.time} ${i.title}` : i.title;
      s.text(s.fit(label, W - 6 - (RX + 15), 15, false), RX + 15, y - 1, 15, K);
      y += ITEM_H;
      shown++;
    }
  }
  return s.px;
}

export function renderPng(state) {
  const px = renderIndices(state);
  const hash = crypto.createHash('sha256').update(px).digest('hex').slice(0, 16);
  return { png: encodeIndexedPng(px, W, H), hash };
}
