// 各接口共用的小工具：校验链接里的密钥、取当前状态。
import crypto from 'node:crypto';
import { listItems, getSettings } from './store.js';
import { nowParts } from './time.js';

export function keyOk(req) {
  const expected = process.env.BOARD_KEY || '';
  const got = String(req.headers['x-key'] || req.query.k || '');
  if (!expected || got.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

export function guard(req, res) {
  if (keyOk(req)) return true;
  res.status(401).json({ error: 'bad key' });
  return false;
}

export function origin(req) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}

export async function loadState() {
  const [items, settings] = await Promise.all([listItems(), getSettings()]);
  const n = nowParts(new Date(), settings.tz);
  return { items, settings, today: { y: n.y, m: n.m, d: n.d } };
}

export function fail(res, err) {
  console.error(err);
  res.status(500).json({ error: String(err && err.message || err) });
}
