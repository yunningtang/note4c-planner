// 手机端：读取全部计划和设置
import { guard, loadState, fail } from '../lib/http.js';
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  try {
    res.setHeader('Cache-Control', 'no-store');
    const state = await loadState();
    // 照片本体有几十 KB，手机用不着，只告诉它有没有
    const ph = state.settings.photo;
    state.settings.photo = ph && ph.data ? { at: ph.at } : null;
    res.status(200).json(state);
  } catch (e) { fail(res, e); }
}
