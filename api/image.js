// 当前的冰箱画面（400×300 四色 PNG）。设备和手机预览都取这张。
import { guard, loadState, fail } from '../lib/http.js';
import { renderPng, PAGES } from '../lib/render.js';
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const state = await loadState();
    const dev = state.settings.device || {};
    // 页面来自 ?page=（手机预览）或图片名里的前缀（设备取图，如 week-abc123.png），否则用设备当前页
    const fromName = String(req.query.name || '').split('-')[0];
    const want = req.query.page || fromName || dev.page;
    const page = (PAGES.find((p) => p.id === want) || PAGES[0]).id;
    const { png } = renderPng({ ...state, page, battery: dev.battery });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', png.length);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).end(png);
  } catch (e) { fail(res, e); }
}
