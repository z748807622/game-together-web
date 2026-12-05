# game-together-web

`game-together-server` 的 Web 前端。React + TypeScript + Vite，已经接好同源 `/ws`、`/api` 开发代理、
nginx 同源部署样例、中继协议 v2 的 TypeScript 客户端、连接调试页，以及**知识抢答**、**猜数字**、
**打飞机**三款玩法。

## 技术栈

| 层   | 选型                          |
| ---- | ----------------------------- |
| 框架 | React 19 + TypeScript         |
| 构建 | Vite 8                        |
| 路由 | React Router 7                |
| 状态 | Zustand                       |
| 协议 | WebSocket 二进制，中继协议 v2 |
| 质量 | oxlint + Prettier + Vitest    |

> Vite 官方模板已内置 **oxlint**（比 ESLint 快，且当前 typescript-eslint 尚不支持 TypeScript 7）。
> 因此没有引入 ESLint；格式化仍由 Prettier 负责。

## 预览

| 手机答题                                                               | 桌面公布                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| <img src="docs/quiz-question-mobile.png" width="260" alt="手机答题" /> | <img src="docs/quiz-reveal.png" width="640" alt="桌面公布" /> |

## 目录结构

```
src/
  app/                   路由与整体布局
    AppLayout.tsx        顶栏、导航、页脚
    router.tsx           浏览器路由
  features/relay/        中继协议客户端（与后端协议一一对应）
    protocol.ts          op / 错误码 / 关闭码 / 类型
    codec.ts             8 字节固定头编解码
    client.ts            RelayClient：握手、房间、心跳、重连、刷新恢复
    wsUrl.ts             WS 地址解析（同源 / ?ws= / 环境变量）
    members.ts           成员 meta 解析与展示模型
    store.ts             Zustand 连接/房间状态
    codec.test.ts        协议黄金向量测试
  features/games/        首页游戏列表数据
    catalog.ts           游戏名、介绍、入口、人数与标签
  features/quiz/         知识抢答：房主权威规则、UI、音效、动效
    core.ts              分类/准备/答题/错题/计分/公布/下一题
    useQuizGame.ts       房主计时、API、sessionStorage、重连同步
    QuizGame.tsx         答题舞台、底部计分条、公布
    audio.ts             Web Audio 点击音 / 3 秒「滴」
    quiz.css             独立答题舞台样式
  lib/health.ts          /healthz 健康检查
  pages/                 首页、连接调试、404
  styles/global.css      全局样式（无 UI 组件库）
public/games/            从 server 迁移的猜数字、打飞机独立页面
deploy/nginx.conf        同源部署 nginx 样例
```

## 快速开始

需要 Node.js >= 24（Vitest 4 的要求）。

```bash
# 终端 1：启动后端（Go 1.27+）
cd ../game-together-server
go run ./cmd/server

# 终端 2：启动前端
cd game-together-web
npm install
npm run dev
```

打开 <http://localhost:5173>：

- `/` 首页展示游戏列表，并请求同源 `/healthz` 显示后端状态，可手动重新检测。
- `/quiz` 知识抢答：房主选分类、所有人准备后开始。
- `/games/bulls.html` 猜数字：双人回合制，各设暗号轮流猜。
- `/games/plane.html` 打飞机：2–4 人合作纵版射击。
- `/connect` 连接调试页（不在一级导航，直接访问）可以连接、创建/加入房间、查看成员和协议事件。
- Vite 把 `/ws`、`/healthz`、`/api` 代理到 `http://127.0.0.1:8080`，前端代码只写同源路径。
- 手机同一局域网访问 `http://<电脑 IP>:5173` 也能用（Vite `host: true`）。

后端当前是开发态：`DevVerifier` 接受任意非空 token，房间只存在内存中。

## 知识抢答

`/quiz` 是独立的答题舞台页（不套营销页布局），当前采用**房主权威**：

1. 房主在大厅设置题目数量（5–10）和每题时间（10–30 秒），输入/选择分类后点「确认分类」；前端先调后端 `POST /api/quiz/questions` 预取题目（按题数额外多取备用题）。
2. 分类通过现有 relay 广播给所有人；玩家点「准备」/取消，房主汇总 `quiz.ready_state`。
3. 所有在线非房主玩家准备后房主可开始；1 人局确认分类后也可直接开始。
4. 按设置的题数和时间进行：5–10 道有效题、每题 10–30 秒；题干出现后 0.8 秒才显示选项。剩余 3 秒「滴」，点选项「木质轻点」；顶栏可静音。
5. 选择即锁定；点「错题」后再点选项会自动取消错题票并正常作答。
6. 全员回应/超时后公布答案；公布 3 秒后自动下一题；全员错题有 800ms 反悔窗口，作废题不占有效题数。
7. 答题页固定一屏（`100dvh`）：HUD、2×2 选项、错题按钮、解析和底部计分条都在视口内，不产生纵向滚动。
8. 底部计分条始终展示全员分数；公布时数字 count-up、`+N` 浮标、名次 FLIP 重排。
9. 结算后房主点「再来一局」会清空分类和准备状态，必须重新确认分类才能开始；题目数量和时间设置会保留。自定义分类最多 200 字。
10. 结算页展示本局全部题目（含作废题）、正确答案与解析，以及每位玩家的作答对错；自己的名字显示为「我」。回顾按中继帧大小分片下发，题目数量较多也不会超帧。

计分：

```
答对 = 100 + 剩余整秒×10 + 连对次数×30
答错/超时 = 0，连对清零
作废题 = 0，连对不变
```

后端题库接口：

- `GET /api/quiz/categories`
- `POST /api/quiz/questions`（返回 answer/explain 给房主；房主负责不提前广播）

详细规则、消息和 API 见 `game-together-server/docs/quiz-game.md`。房主刷新会从 sessionStorage 恢复本局；房主离开/被转移则本局结束。后端配置 `QUIZ_AI_ENABLED` 后由 DeepSeek 生成题目，分类列表会显示「AI」；持久化与 AI 审题仍在后续计划中，见 `game-together-server/docs/quiz-ai-generation.md`。

开发态可直接打开 `/quiz?mock=lobby|ready|all-ready|question|reveal|invalid|result` 预览全部视觉状态，并试听点击音/3 秒「滴」。

## 猜数字与打飞机

这两款游戏迁移自 `game-together-server/web`，保留原有的独立页面与 `window.Relay` 客户端，
静态文件放在 `public/games/`，构建时会原样复制到 `dist/games/`：

- `/games/bulls.html`：双人猜数字，各设一个 4 位暗号，轮流猜直到凑齐 4 个全对。
- `/games/plane.html`：2–4 人合作纵版射击，主机权威模拟，队友发送目标点并渲染 15Hz 快照。

页面仍走同源 `/ws`，断线重连、刷新恢复和二进制 payload 行为与迁移前一致；顶栏「← 返回首页」回到 React 首页。
玩法和协议细节见 `game-together-server/docs/bulls-game.md`、`game-together-server/docs/plane-game.md`。
新增游戏时编辑 `src/features/games/catalog.ts`，首页列表和顶部导航会自动更新；独立 HTML 页面用
`external: true` 标记为整页跳转。

## 环境变量

| 变量                    | 默认                    | 说明                                                        |
| ----------------------- | ----------------------- | ----------------------------------------------------------- |
| `VITE_WS_URL`           | 空                      | 留空走同源 `/ws`；前后端分域时填 `wss://api.example.com/ws` |
| `VITE_DEV_TOKEN`        | `dev-token`             | 开发桩 token，生产接入真实鉴权后去掉                        |
| `VITE_DEV_PROXY_TARGET` | `http://127.0.0.1:8080` | 仅开发/预览服务器使用，不打进产物                           |

`.env.development`、`.env.production` 已提供。临时联调也可以用 `?ws=` 覆盖地址：
`http://localhost:5173/connect?ws=ws%3A%2F%2F127.0.0.1%3A8080%2Fws`。

## 常用命令

| 命令              | 作用                                    |
| ----------------- | --------------------------------------- |
| `npm run dev`     | 开发服务器（含 `/ws`、`/api` 代理）     |
| `npm run build`   | 类型检查 + 生产构建到 `dist/`           |
| `npm run preview` | 预览生产构建（同样带代理）              |
| `npm test`        | Vitest：协议、答题规则、消息、音效/动效 |
| `npm run lint`    | oxlint                                  |
| `npm run format`  | Prettier 写入                           |
| `npm run check`   | lint + 格式检查 + 测试 + 构建           |

## 中继客户端

`src/features/relay` 是 `game-together-server/web/relay.js` 的 TypeScript 移植，字节布局与后端
`internal/protocol` 一致，`codec.test.ts` 用 Golden Vector 做了对账。

```ts
import { RelayClient } from '@/features/relay'

const client = new RelayClient({
  token: 'dev-token',
  resumeKey: 'game-together', // 刷新页面后自动恢复会话
})

client.on('created', (room) => console.log('房间码', room.code))
client.on('joined', (room) => console.log('我是', room.slot, '号位'))
client.on('relay', (message) => console.log(message.from, message.seq, message.payload))
client.on('serverError', (error) => console.error(error.name, error.msg))

await client.connect()
client.create('', { name: '阿伟' }, 'bulls')
// client.join('K7QF', '', { name: '阿伟' })
// client.relay({ t: 'chat', text: 'hi' })
```

已内置：二进制编解码、心跳应答、45s 无帧判活、指数退避重连、`lastSeq` 空洞检测、
`RESYNC` 事件、`sessionStorage` 刷新恢复、类型化事件订阅（`on` 返回取消函数）。

连接/房间状态已经收进 `useRelayStore`，页面直接消费即可：

```tsx
const { status, room, connect, createRoom } = useRelayStore()
```

## 同源部署（nginx）

推荐拓扑：nginx 托管 `dist/`，并把 `/ws` 反代给本机 Go 进程。

```bash
# 1. 构建前端
cd game-together-web
npm ci
npm run build

# 2. 上传 dist/ 到 nginx root
rsync -av --delete dist/ /var/www/game-together/

# 3. 后端只保留 /ws、/healthz 与 /api/quiz/*
cd ../game-together-server
make build
./bin/relay \
  -addr 127.0.0.1:8080 \
  -trusted-proxies 127.0.0.1/32
```

nginx 配置见 [`deploy/nginx.conf`](deploy/nginx.conf)，核心是：

- `/` 用 `try_files $uri $uri/ /index.html` 支持 SPA 路由；
- `/ws` 必须 `proxy_http_version 1.1` 并透传 `Upgrade` / `Connection`；
- `/api/` 反代到同一个 Go 后端，供房主拉分类/题目；
- `proxy_read_timeout` 大于服务端心跳（默认 20s），样例用 120s；
- `-trusted-proxies` 让后端从 `X-Real-IP` 取真实客户端 IP，否则建房限流会按 nginx IP 计算。

部署后验证：

```bash
curl -s https://game.example.com/healthz
# {"ok":true,"rooms":0,"gameTypes":{},"untyped":0}
curl -s https://game.example.com/api/quiz/categories
# {"categories":[...]}
```

## 后续扩展

- 大厅 / 房间列表（后端当前无房间列表接口，需要时在服务端补）；
- 更多游戏模块（猜数字、打飞机等）；
- 知识抢答的题目持久化与 AI 审题（AI 出题已接入后端 Provider）；
- 真实鉴权：登录、token 签发与刷新，替换 `DevVerifier`；
- 需要组件库时再引入（当前手写 CSS，产物轻、无额外依赖）。
