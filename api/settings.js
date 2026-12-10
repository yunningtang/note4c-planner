// 手机端：改名字、改留言
import { guard, fail } from '../lib/http.js';
import { setSetting } from '../lib/store.js';
const clip = (s, n) => Array.from(String(s || '').trim()).slice(0, n).join('');
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    if (req.method !== 'PUT') return res.status(405).json({ error: 'method not allowed' });
    const b = req.body || {};
    if (b.names) await setSetting('names', { a: clip(b.names.a, 4) || '我', b: clip(b.names.b, 4) || 'TA' });
    if (b.note) await setSetting('note', { text: clip(b.note.text, 40), by: ['a', 'b'].includes(b.note.by) ? b.note.by : 'both' });
    res.status(200).json({ ok: true });
  } catch (e) { fail(res, e); }
}
