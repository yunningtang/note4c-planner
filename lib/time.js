// 以家里的时区计算"今天"和"现在几点"。
export const TZ = process.env.TZ_NAME || 'Asia/Shanghai';

export function nowParts(now = new Date()) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  const h = +p.hour % 24;
  return { y: +p.year, m: +p.month, d: +p.day, h, min: +p.minute };
}

// 设备下次醒来的间隔（秒）：白天 30 分钟，夜里 23:00–07:00 一觉睡到 7 点。
export function refreshSeconds(now = new Date()) {
  const { h, min } = nowParts(now);
  const minutes = h * 60 + min;
  const wake = 7 * 60, sleep = 23 * 60;
  if (minutes >= sleep) return (24 * 60 - minutes + wake) * 60;
  if (minutes < wake) return Math.max(300, (wake - minutes) * 60);
  return 1800;
}
