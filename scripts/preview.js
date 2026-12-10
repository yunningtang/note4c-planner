// 用示例数据渲染一张预览图：node scripts/preview.js out.png
import fs from 'node:fs';
import { renderPng } from '../lib/render.js';
const today = { y: 2026, m: 12, d: 11 };
const mk = (title, date, time, owner, n) => ({ id: String(n), title, date, time, owner, done: false, created_at: `2026-12-0${n % 9 + 1}` });
const items = [
  mk('交水电费', '2026-12-09', null, 'a', 1),
  mk('开会', '2026-12-11', '15:00', 'a', 2),
  mk('取快递', '2026-12-11', '18:30', 'b', 3),
  mk('一起看电影《疯狂动物城》', '2026-12-11', '20:00', 'both', 4),
  mk('买牛奶和鸡蛋', '2026-12-11', null, process.argv[3] === 'many' ? 'c' : 'b', 5),
  mk('给妈妈打电话', null, null, process.argv[3] === 'many' ? 'f' : 'a', 6),
  mk('健身', '2026-12-12', '10:00', 'a', 7),
  mk('逛超市', '2026-12-12', null, 'both', 8),
  mk('牙医', '2026-12-14', '09:30', process.argv[3] === 'many' ? 'e' : 'b', 9),
  mk('交房租', '2026-12-15', null, process.argv[3] === 'many' ? 'd' : 'both', 10),
  mk('圣诞晚餐', '2026-12-25', '19:00', 'both', 11),
];
const empty = process.argv[3] === 'empty';
const { png, hash } = renderPng({
  items: empty ? [] : items,
  settings: { people: process.argv[3] === 'many' ? [{ id: 'a', name: '小唐', style: 0 }, { id: 'b', name: '宝宝', style: 1 }, { id: 'c', name: '妈妈', style: 2 }, { id: 'd', name: '爸爸', style: 3 }, { id: 'e', name: 'Amy', style: 4 }, { id: 'f', name: '奶奶', style: 5 }] : process.argv[3] === 'solo' ? [{ id: 'a', name: '小唐', style: 0 }] : [{ id: 'a', name: '小唐', style: 0 }, { id: 'b', name: '宝宝', style: 1 }], note: { text: empty ? '' : '晚上给你带奶茶，等我回家～' } },
  today, battery: 3.9, page: process.env.PAGE || 'plan',
});
fs.writeFileSync(process.argv[2] || 'preview.png', png);
console.log(hash, png.length, 'bytes');
