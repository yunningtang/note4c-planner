// 设备上报的错误日志（TRMNL 固件协议）。记到服务器日志里方便排查。
import { guard } from '../lib/http.js';
export default async function handler(req, res) {
  if (!guard(req, res)) return;
  console.log('device log', JSON.stringify(req.body || {}).slice(0, 4000));
  res.status(204).end();
}
