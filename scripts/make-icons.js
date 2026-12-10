// 生成主屏幕图标：node scripts/make-icons.js
import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
for (const size of [180, 512]) {
  const c = createCanvas(size, size), g = c.getContext('2d'), u = size / 100;
  g.fillStyle = '#fbf6ec'; g.fillRect(0, 0, size, size);
  g.fillStyle = '#1d1b16'; g.fillRect(18 * u, 22 * u, 64 * u, 56 * u);
  g.fillStyle = '#fff'; g.fillRect(22 * u, 34 * u, 56 * u, 40 * u);
  g.fillStyle = '#e5372b'; g.fillRect(27 * u, 40 * u, 8 * u, 8 * u);
  g.fillStyle = '#f7cf1d'; g.fillRect(27 * u, 52 * u, 8 * u, 8 * u);
  g.fillStyle = '#1d1b16';
  g.fillRect(40 * u, 42 * u, 32 * u, 4 * u); g.fillRect(40 * u, 54 * u, 24 * u, 4 * u); g.fillRect(27 * u, 65 * u, 45 * u, 3 * u);
  fs.writeFileSync(`public/icon-${size}.png`, c.toBuffer('image/png'));
}
