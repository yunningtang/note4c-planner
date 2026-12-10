// 手机端：读取全部计划和设置
import { guard, loadState, fail } from '../lib/http.js';
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(await loadState());
  } catch (e) { fail(res, e); }
}
