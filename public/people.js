// 成员列表（浏览器和服务器共用）。每个人有 id、名字和一种标记样式。
// 四色屏只有黑白红黄，所以用"底色 + 名字第一个字"来区分人，最多 6 位。
export const MAX_PEOPLE = 6;

export function getPeople(settings) {
  if (Array.isArray(settings.people) && settings.people.length) return settings.people;
  const n = settings.names || { a: '我', b: 'TA' };
  return [{ id: 'a', name: n.a, style: 0 }, { id: 'b', name: n.b, style: 1 }];
}

export function cleanPeople(input) {
  if (!Array.isArray(input)) return null;
  const out = [];
  const seen = new Set();
  for (const p of input.slice(0, MAX_PEOPLE)) {
    const id = String(p && p.id || '');
    const name = Array.from(String(p && p.name || '').trim()).slice(0, 4).join('');
    if (!/^[a-z0-9]{1,8}$/.test(id) || seen.has(id) || !name) continue;
    seen.add(id);
    out.push({ id, name, style: Math.min(5, Math.max(0, parseInt(p.style, 10) || 0)) });
  }
  return out.length ? out : null;
}

export const initial = (name) => Array.from(name || '?')[0];
