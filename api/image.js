// 当前的冰箱画面（400×300 四色 PNG）。设备和手机预览都取这张。
import { guard, loadState, fail } from '../lib/http.js';
import { renderPng } from '../lib/render.js';
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const state = await loadState();
    const { png } = renderPng({ ...state, battery: state.settings.device && state.settings.device.battery });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', png.length);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).end(png);
  } catch (e) { fail(res, e); }
}
