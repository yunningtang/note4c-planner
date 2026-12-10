import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEntry } from '../public/parse.js';

// 2026-12-11 是周五
const today = { y: 2026, m: 12, d: 11 };
const p = (s) => { const r = parseEntry(s, today); return [r.title, r.date, r.time]; };

test('相对日期', () => {
  assert.deepEqual(p('明天下午三点开会'), ['开会', '2026-12-12', '15:00']);
  assert.deepEqual(p('今晚8点看电影'), ['看电影', '2026-12-11', '20:00']);
  assert.deepEqual(p('后天上午十点半牙医'), ['牙医', '2026-12-13', '10:30']);
  assert.deepEqual(p('大后天交房租'), ['交房租', '2026-12-14', null]);
  assert.deepEqual(p('三天后取快递'), ['取快递', '2026-12-14', null]);
  assert.deepEqual(p('明早七点跑步'), ['跑步', '2026-12-12', '07:00']);
});
test('星期', () => {
  assert.deepEqual(p('周五晚上七点吃火锅'), ['吃火锅', '2026-12-11', '19:00']);
  assert.deepEqual(p('周三健身'), ['健身', '2026-12-16', null]);
  assert.deepEqual(p('下周一9:30体检'), ['体检', '2026-12-14', '09:30']);
  assert.deepEqual(p('星期天去爬山'), ['去爬山', '2026-12-13', null]);
  assert.deepEqual(p('下周六搬家'), ['搬家', '2026-12-19', null]);
});
test('具体日期', () => {
  assert.deepEqual(p('12月25号晚上7点圣诞晚餐'), ['圣诞晚餐', '2026-12-25', '19:00']);
  assert.deepEqual(p('1月3日回家'), ['回家', '2027-01-03', null]);
  assert.deepEqual(p('20号交电费'), ['交电费', '2026-12-20', null]);
  assert.deepEqual(p('5号发工资'), ['发工资', '2027-01-05', null]);
  assert.deepEqual(p('12/24 平安夜'), ['平安夜', '2026-12-24', null]);
});
test('时间', () => {
  assert.deepEqual(p('今天中午12点吃饭'), ['吃饭', '2026-12-11', '12:00']);
  assert.deepEqual(p('今天中午一点午睡'), ['午睡', '2026-12-11', '13:00']);
  assert.deepEqual(p('明天凌晨5点赶飞机'), ['赶飞机', '2026-12-12', '05:00']);
  assert.deepEqual(p('明天两点一刻面试'), ['面试', '2026-12-12', '14:15']);
  assert.deepEqual(p('明天18:05接人'), ['接人', '2026-12-12', '18:05']);
});
test('没有日期时间', () => {
  assert.deepEqual(p('买牛奶'), ['买牛奶', null, null]);
  assert.deepEqual(p('记得给妈妈打电话'), ['给妈妈打电话', null, null]);
  assert.deepEqual(p('过好日子'), ['过好日子', null, null]);
});
test('一起', () => {
  assert.equal(parseEntry('明天我们一起逛超市', today).owner, 'both');
  assert.equal(parseEntry('明天开会', today).owner, null);
});

import { nowParts, refreshSeconds, validTz } from '../lib/time.js';
test('时区', () => {
  const t = new Date('2026-12-11T02:30:00Z');
  assert.deepEqual(nowParts(t, 'Asia/Shanghai'), { y: 2026, m: 12, d: 11, h: 10, min: 30 });
  assert.deepEqual(nowParts(t, 'America/Los_Angeles'), { y: 2026, m: 12, d: 10, h: 18, min: 30 });
  assert.equal(refreshSeconds(t, 'Asia/Shanghai'), 1800);
  // 纽约此时 21:30 → 白天节奏；东京 11:30 → 白天；伦敦 02:30 → 睡到 7 点
  assert.equal(refreshSeconds(t, 'Europe/London'), 4.5 * 3600);
  assert.equal(validTz('Mars/Olympus'), false);
  assert.equal(nowParts(t, 'Mars/Olympus').h, 10);
});

import { nextPage, enabledPages } from '../lib/render.js';
test('按键翻页', () => {
  const s = { pages: ['plan', 'week', 'month'] };
  assert.equal(nextPage(s, 'plan', 'EXT1'), 'week');
  assert.equal(nextPage(s, 'month', 'EXT1'), 'plan');
  assert.equal(nextPage(s, 'plan', 'EXT0'), 'month');
  assert.equal(nextPage(s, 'week', 'timer'), 'week');
  assert.equal(nextPage(s, undefined, 'timer'), 'plan');
  assert.equal(nextPage({ pages: ['plan'] }, 'plan', 'EXT1'), 'plan');
  // 当前页被关掉后回到第一页
  assert.equal(nextPage({ pages: ['plan', 'month'] }, 'week', 'timer'), 'plan');
  assert.deepEqual(enabledPages({ pages: ['month'] }), ['plan', 'month']);
});
