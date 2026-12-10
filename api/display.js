// 设备每次醒来调用（TRMNL 固件协议）：告诉它图片地址和下次多久再醒。
// 图片地址里带内容哈希，内容没变地址就不变，设备就不会白白刷屏。
import { guard, origin, devicePrefix, loadState, fail } from '../lib/http.js';
import { renderPng } from '../lib/render.js';
import { setSetting } from '../lib/store.js';
import { refreshSeconds } from '../lib/time.js';
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const battery = parseFloat(req.headers['battery-voltage']) || null;
    const state = await loadState();
    const { hash } = renderPng({ ...state, battery });
    await setSetting('device', {
      battery,
      rssi: parseInt(req.headers.rssi, 10) || null,
      fw: req.headers['fw-version'] || null,
      seen: new Date().toISOString(),
      hash,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      status: 0,
      image_url: `${origin(req)}${devicePrefix(req)}/img/${hash}.png`,
      filename: hash,
      refresh_rate: refreshSeconds(new Date(), state.settings.tz),
      update_firmware: false,
      firmware_url: '',
      reset_firmware: false,
      special_function: 'none',
    });
  } catch (e) { fail(res, e); }
}
