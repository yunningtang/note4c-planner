// 把一句中文口语（"明天下午三点开会"）拆成 日期 / 时间 / 事项。
// 浏览器和服务器共用。today 形如 { y, m, d }（本地日历日期）。

const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const NUM = '[0-9零〇一二两三四五六七八九十]{1,3}';

export function cnNum(s) {
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (s === '十') return 10;
  let m = s.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/);
  if (m) return (m[1] ? CN[m[1]] : 1) * 10 + (m[2] ? CN[m[2]] : 0);
  if (s.length === 1 && s in CN) return CN[s];
  return NaN;
}

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (dt) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
// 用 UTC 零点表示"日历日期"，避免时区干扰
export const toDate = (t) => new Date(Date.UTC(t.y, t.m - 1, t.d));
export const addDays = (dt, n) => new Date(dt.getTime() + n * 86400000);
export const fromYmd = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const WEEK = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0, 末: 6 };

export function parseEntry(input, today) {
  let text = String(input || '').trim();
  const base = toDate(today);
  let date = null;
  let time = null;
  let periodHint = null; // 'am' | 'pm' | 'noon' | 'night'
  let owner = null;

  const take = (re, fn) => {
    const m = text.match(re);
    if (!m) return false;
    const ok = fn(m);
    if (ok === false) return false;
    text = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).trim();
    return true;
  };

  // ---- 日期 ----
  take(/大后天/, () => { date = addDays(base, 3); }) ||
  take(/后天/, () => { date = addDays(base, 2); }) ||
  take(/明[天日]|明(?=[早晚])/, () => { date = addDays(base, 1); }) ||
  take(/今[天日]|今(?=[早晚])/, () => { date = base; }) ||
  take(new RegExp(`(${NUM})天[之以]?后`), (m) => {
    const n = cnNum(m[1]);
    if (isNaN(n)) return false;
    date = addDays(base, n);
  }) ||
  take(new RegExp(`(?:(\\d{4})年)?(${NUM})月(${NUM})[日号]?`), (m) => {
    const mo = cnNum(m[2]), d = cnNum(m[3]);
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return false;
    let y = m[1] ? parseInt(m[1], 10) : today.y;
    let dt = new Date(Date.UTC(y, mo - 1, d));
    if (!m[1] && dt < base) dt = new Date(Date.UTC(y + 1, mo - 1, d));
    date = dt;
  }) ||
  take(/(?<![\d:：.])(\d{1,2})[\/.](\d{1,2})(?![\d:：])/, (m) => {
    const mo = +m[1], d = +m[2];
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return false;
    let dt = new Date(Date.UTC(today.y, mo - 1, d));
    if (dt < base) dt = new Date(Date.UTC(today.y + 1, mo - 1, d));
    date = dt;
  }) ||
  take(/(下下|下|这|本)?(?:周|星期|礼拜)([一二三四五六日天末])/, (m) => {
    const target = WEEK[m[2]];
    const cur = base.getUTCDay();
    const mondayOffset = (cur + 6) % 7; // 距离本周一的天数
    const targetOffset = (target + 6) % 7;
    let diff = targetOffset - mondayOffset;
    if (m[1] === '下') diff += 7;
    else if (m[1] === '下下') diff += 14;
    else if (!m[1] && diff < 0) diff += 7; // "周三"已过 → 下周三
    date = addDays(base, diff);
  }) ||
  take(new RegExp(`(?<![0-9])(${NUM})[号日](?!子)`), (m) => {
    const d = cnNum(m[1]);
    if (!(d >= 1 && d <= 31)) return false;
    let dt = new Date(Date.UTC(today.y, today.m - 1, d));
    if (dt < base) dt = new Date(Date.UTC(today.y, today.m, d));
    date = dt;
  });

  // ---- 时间 ----
  const PERIOD = '(凌晨|早上|早晨|清晨|上午|中午|下午|傍晚|晚上|今晚|夜里|半夜|早|晚)?';
  const periodOf = (p) => {
    if (!p) return null;
    if (/凌晨|早|清晨|上午/.test(p)) return 'am';
    if (/中午/.test(p)) return 'noon';
    if (/半夜|夜里/.test(p)) return 'night';
    return 'pm';
  };
  const setTime = (p, h, mi) => {
    const per = periodOf(p);
    if (isNaN(h) || isNaN(mi) || h > 24 || mi > 59) return false;
    if (per === 'pm' && h < 12) h += 12;
    else if (per === 'noon' && h < 11) h += 12;
    else if (per === 'night' && h === 12) h = 0;
    else if (!per && h >= 1 && h <= 6) h += 12; // 没说上下午的"三点"按下午算
    if (h === 24) h = 0;
    time = `${pad(h)}:${pad(mi)}`;
  };
  take(new RegExp(`${PERIOD}(\\d{1,2})[:：](\\d{2})`), (m) => setTime(m[1], +m[2], +m[3])) ||
  take(new RegExp(`${PERIOD}(${NUM})[点點时](半|一刻|三刻|(${NUM})分?)?`), (m) => {
    const h = cnNum(m[2]);
    let mi = 0;
    if (m[3] === '半') mi = 30;
    else if (m[3] === '一刻') mi = 15;
    else if (m[3] === '三刻') mi = 45;
    else if (m[4]) mi = cnNum(m[4]);
    return setTime(m[1], h, mi);
  });

  // 只说了"今晚 / 今早"且带时间 → 归到今天
  if (!date && time && /今晚|今早/.test(input)) date = base;

  // ---- 谁的 ----
  if (/一起|我们|咱们|咱俩|我俩|两个人/.test(text)) owner = 'both';

  // ---- 清理事项文字 ----
  let title = text
    .replace(/^(提醒我|记得|记一下|帮我记|我要|要)\s*/, '')
    .replace(/^[\s,，。.、的]+|[\s,，。.、]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!title) title = String(input || '').trim();

  return { title, date: date ? ymd(date) : null, time, owner, periodHint };
}

const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export function dayLabel(dateStr, today) {
  const base = toDate(today);
  const dt = fromYmd(dateStr);
  const diff = Math.round((dt - base) / 86400000);
  const md = `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`;
  if (diff === 0) return '今天';
  if (diff === 1) return `明天 ${WD[dt.getUTCDay()]}`;
  if (diff === 2) return `后天 ${WD[dt.getUTCDay()]}`;
  return `${WD[dt.getUTCDay()]} ${md}`;
}
export { WD };
