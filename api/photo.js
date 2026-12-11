// 手机端：上传或删除冰箱上的照片。照片在手机上已经转成 400×300 四色点阵（每像素 2 位，共 30000 字节）。
import { guard, fail } from '../lib/http.js';
import { setSetting } from '../lib/store.js';
const PHOTO_BYTES = 30000;   // 400×300，每像素 2 位
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    if (req.method === 'DELETE') {
      await setSetting('photo', null);
      return res.status(200).json({ ok: true });
    }
    if (req.method !== 'PUT') return res.status(405).json({ error: 'method not allowed' });
    const data = String((req.body || {}).data || '');
    if (!/^[A-Za-z0-9+/]+=*$/.test(data) || Buffer.from(data, 'base64').length !== PHOTO_BYTES) {
      return res.status(400).json({ error: 'bad photo' });
    }
    const at = new Date().toISOString();
    await setSetting('photo', { data, at });
    res.status(200).json({ ok: true, at });
  } catch (e) { fail(res, e); }
}
