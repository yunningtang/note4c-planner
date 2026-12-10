// 设备首次联网时调用（TRMNL 固件协议）：发给它一个访问令牌。
import { guard, origin } from '../lib/http.js';
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  const k = req.query.k;
  res.status(200).json({
    status: 200,
    api_key: 'fridge',
    friendly_id: 'FRIDGE',
    image_url: `${origin(req)}/d/${k}/img/setup.png`,
    message: 'Fridge note connected',
  });
}
