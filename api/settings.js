// 手机端：改名字、改留言
import { guard, fail } from '../lib/http.js';
import { setSetting } from '../lib/store.js';
import { validTz } from '../lib/time.js';
import { cleanPeople } from '../public/people.js';
const clip = (s, n) => Array.from(String(s || '').trim()).slice(0, n).join('');
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    if (req.method !== 'PUT') return res.status(405).json({ error: 'method not allowed' });
    const b = req.body || {};
    if (b.people) {
      const people = cleanPeople(b.people);
      if (!people) return res.status(400).json({ error: 'bad people' });
      await setSetting('people', people);
    }
    if (b.note) await setSetting('note', { text: clip(b.note.text, 40), by: /^[a-z0-9]{1,8}$/.test(b.note.by || '') ? b.note.by : 'both' });
    if (Array.isArray(b.pages)) await setSetting('pages', ['plan', 'week', 'photo'].filter((id) => id === 'plan' || b.pages.includes(id)));
    if (b.tz) {
      if (!validTz(b.tz)) return res.status(400).json({ error: 'bad timezone' });
      await setSetting('tz', b.tz);
    }
    res.status(200).json({ ok: true });
  } catch (e) { fail(res, e); }
}
