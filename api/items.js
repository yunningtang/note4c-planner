// 手机端：新增 / 修改 / 删除一条计划
import { guard, fail } from '../lib/http.js';
import { addItem, updateItem, deleteItem } from '../lib/store.js';
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    const id = req.query.id;
    if (req.method === 'POST') return res.status(200).json(await addItem(req.body || {}));
    if (req.method === 'PATCH' && id) return res.status(200).json(await updateItem(id, req.body || {}) || {});
    if (req.method === 'DELETE' && id) { await deleteItem(id); return res.status(200).json({ ok: true }); }
    res.status(405).json({ error: 'method not allowed' });
  } catch (e) { fail(res, e); }
}
