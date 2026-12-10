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
- 标记：每个人一个带名字首字的小色块，小黑点表示大家一起的。
- 底部黄条：留言。
- 白天每 30 分钟更新；23:00–07:00 不更新；内容没变不刷屏；按设备正面按键立即更新。

## 谁能打开

默认不设门槛：知道网址就能用，设备的服务器地址直接填 `https://你的域名`。网址别公开贴出去。

想加一道门：在 Vercel 把环境变量 `REQUIRE_KEY` 设成 `1`。之后手机要用 `https://你的域名/?k=BOARD_KEY的值` 打开，设备的服务器地址填 `https://你的域名/d/BOARD_KEY的值`。

## 成员

在手机网页右上角可以添加、删除、改名，最多 6 位。四色屏只有黑白红黄，所以每个人用"底色 + 名字第一个字"的小方块区分；只有一个人时不显示标记。删掉某人后，TA 名下的事变成"大家的"。

## 环境变量

| 名称 | 说明 |
| --- | --- |
| `BOARD_KEY` | 服务器访问数据库用的密钥（也是开启 `REQUIRE_KEY` 后的访问密钥） |
| `SUPABASE_URL` | Supabase 项目地址 |
| `SUPABASE_KEY` | Supabase 的 publishable key。数据库策略还会核对 `BOARD_KEY`，单有它读不到数据 |
| `REQUIRE_KEY` | 可选，设成 `1` 后必须带密钥才能访问 |
| `TZ_NAME` | 可选，初始时区，默认 `Asia/Shanghai`；之后可在手机网页里随时改 |

数据表和访问策略见 `supabase/schema.sql`（把其中的占位符换成 `BOARD_KEY` 的 SHA-256）。

## 本地运行

```bash
npm install
npm run dev   # 打开 http://localhost:3000 ，数据存在 .data/
npm test                     # 口语解析的测试
node scripts/preview.js out.png   # 用示例数据渲染一张屏幕图
```

## 刷固件

用电脑上的 Chrome 或 Edge 打开 `https://你的域名/flash/`，按页面上的四步做：连接 → 备份原厂固件 → 刷入 → 连 Wi-Fi 并填服务器地址。

固件是 [atchoum31/trmnl-firmware-note4c](https://github.com/atchoum31/trmnl-firmware-note4c) 的 `v1.8.19-note4c`（GPL-3.0），未经改动，烧录前会核对 SHA-256。只适用于 NOTE4C，不能刷到黑白的 NOTE4 上。

字体为 Noto Sans SC（SIL OFL，见 `fonts/LICENSE_FONT`）。
