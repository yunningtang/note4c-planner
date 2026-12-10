# 冰箱贴计划表（ZECTRIX NOTE4C）

两个人共用的计划表：在手机上说一句话或打一行字，贴在冰箱上的 NOTE4C 四色墨水屏就会显示出来。

```
手机网页（语音/打字） ──► 云端（Vercel + Supabase） ◄── NOTE4C 每 30 分钟来取一张图
```

- **手机端** `public/`：网页应用，可添加到主屏幕。"明天下午三点开会"会自动拆成日期、时间、事项。
- **云端** `api/` `lib/`：存计划，并排成 400×300 的四色 PNG。
- **设备端**：刷社区版 TRMNL 固件（`public/flash/` 里有浏览器烧录页），它只负责定时取图显示。

## 屏幕怎么排

- 顶栏：日期、星期，右边是两个人的颜色图例。
- 左栏"今天"：过期未完成的（红字）→ 今天有时间的按时间 → 今天没时间的 → 没定日子的。
- 右栏"接下来"：未来 30 天，按日期分组。
- 颜色：红块是一个人，黄块是另一个人，黑块是两人一起的。
- 底部黄条：留言。
- 白天每 30 分钟更新；23:00–07:00 不更新；内容没变不刷屏；按设备正面按键立即更新。

## 没有登录，靠专属链接

所有接口都要带环境变量 `BOARD_KEY` 里的那串密钥。手机用 `https://你的域名/?k=密钥` 打开，设备的服务器地址填 `https://你的域名/d/密钥`。别把链接发给别人。

## 环境变量

| 名称 | 说明 |
| --- | --- |
| `BOARD_KEY` | 专属链接里的密钥，一长串随机字符 |
| `SUPABASE_URL` | Supabase 项目地址 |
| `SUPABASE_KEY` | Supabase 的 publishable key。数据库策略还会核对 `BOARD_KEY`，单有它读不到数据 |
| `TZ_NAME` | 初始时区，默认 `Asia/Shanghai`；之后可在手机网页里随时改 |

数据表和访问策略见 `supabase/schema.sql`（把其中的占位符换成 `BOARD_KEY` 的 SHA-256）。

## 本地运行

```bash
npm install
BOARD_KEY=test npm run dev   # 打开 http://localhost:3000/?k=test ，数据存在 .data/
npm test                     # 口语解析的测试
node scripts/preview.js out.png   # 用示例数据渲染一张屏幕图
```

## 刷固件

用电脑上的 Chrome 或 Edge 打开 `https://你的域名/flash/?k=密钥`，按页面上的四步做：连接 → 备份原厂固件 → 刷入 → 连 Wi-Fi 并填服务器地址。

固件是 [atchoum31/trmnl-firmware-note4c](https://github.com/atchoum31/trmnl-firmware-note4c) 的 `v1.8.19-note4c`（GPL-3.0），未经改动，烧录前会核对 SHA-256。只适用于 NOTE4C，不能刷到黑白的 NOTE4 上。

字体为 Noto Sans SC（SIL OFL，见 `fonts/LICENSE_FONT`）。
