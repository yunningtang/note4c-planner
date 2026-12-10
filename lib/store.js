// 数据存取。线上用 Supabase：只从服务器端访问，并且每个请求都带上 BOARD_KEY，
// 数据库的行级安全策略会核对它，所以光有 Supabase 的公开密钥读不到任何数据。
// 本地开发没配 Supabase 时退回到一个 JSON 文件。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_KEY;
const useSupabase = !!(URL_ && KEY);

async function sb(pathAndQuery, { method = 'GET', body, prefer } = {}) {
  const res = await fetch(`${URL_}/rest/v1/${pathAndQuery}`, {
    method,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      'x-board-key': process.env.BOARD_KEY || '',
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`supabase ${method} ${pathAndQuery}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// ---- 本地文件后备 ----
const FILE = path.join(process.env.DATA_DIR || '.data', 'db.json');
function readLocal() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { items: [], settings: {} }; }
}
function writeLocal(db) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
}

const FIELDS = ['title', 'date', 'time', 'owner', 'done'];
function clean(input) {
  const out = {};
  for (const k of FIELDS) if (k in input) out[k] = input[k];
  if ('title' in out) out.title = String(out.title).trim().slice(0, 80);
  if ('date' in out) out.date = /^\d{4}-\d{2}-\d{2}$/.test(out.date || '') ? out.date : null;
  if ('time' in out) out.time = /^\d{2}:\d{2}$/.test(out.time || '') ? out.time : null;
  if ('owner' in out) out.owner = /^[a-z0-9]{1,8}$/.test(out.owner || '') ? out.owner : 'both';
  if ('done' in out) {
    out.done = !!out.done;
    out.done_at = out.done ? new Date().toISOString() : null;
  }
  return out;
}

export async function listItems() {
  // 勾掉超过 3 天的自动清理
  const cutoff = new Date(Date.now() - 3 * 86400000).toISOString();
  if (useSupabase) {
    await sb(`items?done=eq.true&done_at=lt.${encodeURIComponent(cutoff)}`, { method: 'DELETE' });
    return sb('items?select=*&order=created_at.asc');
  }
  const db = readLocal();
  const kept = db.items.filter((i) => !(i.done && i.done_at && i.done_at < cutoff));
  if (kept.length !== db.items.length) { db.items = kept; writeLocal(db); }
  return db.items;
}

export async function addItem(input) {
  const row = clean({ owner: 'both', date: null, time: null, ...input, done: false });
  if (!row.title) throw new Error('title required');
  if (useSupabase) return (await sb('items', { method: 'POST', body: row, prefer: 'return=representation' }))[0];
  const db = readLocal();
  const item = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...row };
  db.items.push(item);
  writeLocal(db);
  return item;
}

export async function updateItem(id, input) {
  const patch = clean(input);
  if (useSupabase) {
    return (await sb(`items?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: patch, prefer: 'return=representation' }))[0];
  }
  const db = readLocal();
  const item = db.items.find((i) => i.id === id);
  if (item) { Object.assign(item, patch); writeLocal(db); }
  return item;
}

export async function deleteItem(id) {
  if (useSupabase) { await sb(`items?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }); return; }
  const db = readLocal();
  db.items = db.items.filter((i) => i.id !== id);
  writeLocal(db);
}

const DEFAULTS = { pages: ['plan'], tz: process.env.TZ_NAME || 'Asia/Shanghai', names: { a: '我', b: 'TA' }, note: { text: '', by: 'both' }, device: null };

export async function getSettings() {
  let stored = {};
  if (useSupabase) {
    for (const r of await sb('settings?select=key,value')) stored[r.key] = r.value;
  } else {
    stored = readLocal().settings || {};
  }
  return { ...DEFAULTS, ...stored };
}

export async function setSetting(key, value) {
  if (useSupabase) {
    await sb('settings?on_conflict=key', { method: 'POST', body: { key, value }, prefer: 'resolution=merge-duplicates' });
    return;
  }
  const db = readLocal();
  db.settings = { ...(db.settings || {}), [key]: value };
  writeLocal(db);
}
