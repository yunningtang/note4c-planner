// 各接口共用的小工具：校验链接里的密钥、取当前状态。
import crypto from 'node:crypto';
import { listItems, getSettings } from './store.js';
import { nowParts } from './time.js';
import { getPeople } from '../public/people.js';

// 设备用的地址前缀：需要密钥时带上 /d/密钥
export const devicePrefix = (req) => (keyRequired() ? `/d/${req.query.k}` : '');

// 默认不设门槛：知道网址就能用。想加回密钥，把环境变量 REQUIRE_KEY 设成 1。
export const keyRequired = () => process.env.REQUIRE_KEY === '1';

export function keyOk(req) {
  if (!keyRequired()) return true;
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
  settings.people = getPeople(settings);
  const n = nowParts(new Date(), settings.tz);
  return { items, settings, today: { y: n.y, m: n.m, d: n.d } };
}

export function fail(res, err) {
  console.error(err);
  res.status(500).json({ error: String(err && err.message || err) });
}
